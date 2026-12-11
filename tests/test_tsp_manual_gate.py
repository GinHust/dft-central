import pathlib
import sys
import tempfile
import unittest
from types import SimpleNamespace

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from central_auto import MANUAL_GATE_PREFIX, manual_gate_step, visible_queued_ids


class Queue:
    def __init__(self, jobs=(), slots=1):
        self.jobs = [dict(job) for job in jobs]
        self.slots = slots
        self.calls = []
        self.next_id = 100

    def data(self):
        running = sum(job['state'] == 'running' for job in self.jobs)
        return [dict(job) for job in self.jobs], '', f'{running}/{self.slots}', ''

    def run(self, *args):
        self.calls.append(args)
        if args[1] == '-S':
            self.slots = int(args[2])
        elif args[1] == '-B':
            self.next_id += 1
            self.jobs.append({'id': str(self.next_id), 'state': 'queued', 'label': args[3]})
            if not any(job['state'] == 'running' for job in self.jobs):
                self.jobs[-1]['state'] = 'running'
            return SimpleNamespace(returncode=0, stdout=str(self.next_id), stderr='')
        elif args[1] == '-U':
            first, second = args[2].split('-')
            a = next(i for i, job in enumerate(self.jobs) if job['id'] == first)
            b = next(i for i, job in enumerate(self.jobs) if job['id'] == second)
            self.jobs[a], self.jobs[b] = self.jobs[b], self.jobs[a]
        elif args[1] == '-r':
            self.jobs = [job for job in self.jobs if job['id'] != args[2]]
        return SimpleNamespace(returncode=0, stdout='', stderr='')


class ManualGateTests(unittest.TestCase):
    def test_reordering_uses_only_visible_tsp_jobs(self):
        queue = Queue([{'id': '1', 'state': 'running', 'label': 'first'},
                       {'id': '101', 'state': 'queued', 'label': MANUAL_GATE_PREFIX + 'a' * 16},
                       {'id': '2', 'state': 'queued', 'label': 'second'},
                       {'id': '3', 'state': 'queued', 'label': 'third'}])
        def ids():
            return [job['id'] for job in queue.jobs if job['state'] == 'queued']
        self.assertEqual(visible_queued_ids(ids, queue.data), ['2', '3'])
        queue.run('tsp', '-U', '2-3')
        self.assertEqual(visible_queued_ids(ids, queue.data), ['3', '2'])
        self.assertEqual(queue.jobs[1]['id'], '101')

    def test_reordering_stops_if_tsp_queue_cannot_be_read(self):
        with self.assertRaisesRegex(ValueError, 'Không xác nhận được hàng đợi TSP'):
            visible_queued_ids(lambda: ['2'], lambda: ([], '', '', 'tsp unavailable'))

    def test_busy_machine_holds_new_tsp_jobs_until_manual_process_ends(self):
        queue = Queue()
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            self.assertEqual(manual_gate_step(queue.data, queue.run, root, True), 'guarding')
            gate = queue.jobs[0]
            self.assertEqual(gate['state'], 'running')
            self.assertTrue(gate['label'].startswith(MANUAL_GATE_PREFIX))
            queue.jobs.append({'id': '7', 'state': 'queued', 'label': 'real job'})
            self.assertEqual(manual_gate_step(queue.data, queue.run, root, True), 'guarding')
            self.assertEqual(queue.jobs[1]['state'], 'queued')
            self.assertEqual(manual_gate_step(queue.data, queue.run, root, False), 'released')
            self.assertEqual(len(list(root.glob('.dft-manual-gate-*'))), 1)

    def test_gate_moves_ahead_of_existing_queued_jobs_without_reordering_them(self):
        queue = Queue([{'id': '1', 'state': 'running', 'label': 'first'},
                       {'id': '2', 'state': 'queued', 'label': 'second'},
                       {'id': '3', 'state': 'queued', 'label': 'third'}])
        with tempfile.TemporaryDirectory() as folder:
            manual_gate_step(queue.data, queue.run, pathlib.Path(folder), True)
        self.assertEqual([job['id'] for job in queue.jobs if job['state'] == 'queued'][1:], ['2', '3'])
        self.assertTrue(queue.jobs[1]['label'].startswith(MANUAL_GATE_PREFIX))

    def test_existing_gate_recovers_after_monitor_restart_and_one_slot_is_enforced(self):
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            queue = Queue([{'id': '8', 'state': 'queued',
                            'label': MANUAL_GATE_PREFIX + 'a' * 16}], slots=2)
            manual_gate_step(queue.data, queue.run, root, True)
            self.assertEqual(queue.slots, 1)
            self.assertEqual(len([call for call in queue.calls if call[1] == '-B']), 0)
            manual_gate_step(queue.data, queue.run, root, False)
            self.assertFalse(queue.jobs)
            self.assertTrue((root / ('.dft-manual-gate-' + 'a' * 16)).exists())

    def test_released_gate_is_replaced_if_new_terminal_work_appears(self):
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            old = MANUAL_GATE_PREFIX + 'b' * 16
            (root / ('.dft-manual-gate-' + 'b' * 16)).touch()
            queue = Queue([{'id': '9', 'state': 'running', 'label': old}])
            manual_gate_step(queue.data, queue.run, root, True)
            new = [job for job in queue.jobs if job['label'].startswith(MANUAL_GATE_PREFIX)
                   and job['label'] != old]
            self.assertEqual(len(new), 1)
            self.assertEqual(new[0]['state'], 'queued')

    def test_finished_internal_gates_are_removed_without_touching_user_jobs(self):
        with tempfile.TemporaryDirectory() as folder:
            queue = Queue([{'id':'4','state':'finished','label':MANUAL_GATE_PREFIX+'a'*16},
                           {'id':'5','state':'finished','label':'user calculation'},
                           {'id':'6','state':'queued','label':'another calculation'}])
            result = manual_gate_step(queue.data,queue.run,pathlib.Path(folder),False)
            self.assertEqual(result,'idle')
            self.assertEqual([job['id'] for job in queue.jobs],['5','6'])
            self.assertEqual([call for call in queue.calls if call[1]=='-r'],[('tsp','-r','4')])


if __name__ == '__main__':
    unittest.main()
