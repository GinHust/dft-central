import pathlib
import sys
import tempfile
import threading
import unittest
from types import SimpleNamespace

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from central_auto import held_queue_order


class HeldQueue:
    def __init__(self, root, running_gate):
        self.root = pathlib.Path(root)
        self.old_key = 'H' + 'a' * 16
        self.jobs = [
            {'id': '90', 'state': 'running' if running_gate else 'queued',
             'label': 'DFT-HOLD-GATE-' + self.old_key},
            {'id': '1', 'state': 'queued', 'label': 'held',
             'command': 'pw.x', 'directory': '/work'},
            {'id': '2', 'state': 'queued', 'label': 'new',
             'command': 'ph.x', 'directory': '/work'},
        ]
        if not running_gate:
            self.jobs.insert(0, {'id': '0', 'state': 'running', 'label': 'earlier'})
        self.records = {self.old_key: {'mode': 'gate', 'phase': 'gated',
                        'task': dict(next(j for j in self.jobs if j['id'] == '1')),
                        'scope': 'same-queue'}}
        self.released = []
        self.calls = []

    def queue_data(self):
        return [dict(job) for job in self.jobs], '', '1/1', ''

    def gate_status(self, key, record, jobs):
        gate = next((j for j in jobs if j['label'] == 'DFT-HOLD-GATE-' + key), None)
        target = next((j for j in jobs if j['id'] == record['task']['id']), None)
        pending = [j['id'] for j in jobs if j['state'] == 'queued']
        if not gate or not target or target['state'] != 'queued':
            return None, gate
        if gate['state'] == 'running' and pending[0] == target['id']:
            return target, gate
        if gate['state'] == 'queued' and pending.index(target['id']) == pending.index(gate['id']) + 1:
            return target, gate
        return None, gate

    def command(self, *args):
        self.calls.append(args)
        if args[1] == '-U':
            first, second = args[2].split('-')
            a = next(i for i, job in enumerate(self.jobs) if job['id'] == first)
            b = next(i for i, job in enumerate(self.jobs) if job['id'] == second)
            self.jobs[a], self.jobs[b] = self.jobs[b], self.jobs[a]
        elif args[1] == '-r':
            self.jobs = [job for job in self.jobs if job['id'] != args[2]]
        return SimpleNamespace(returncode=0, stderr='', stdout='')

    def submit(self, args, **kwargs):
        self.jobs.append({'id': '91', 'state': 'queued', 'label': args[3]})
        return SimpleNamespace(returncode=0, stderr='', stdout='91')

    def release(self, key):
        self.released.append(key)
        gate = next(j for j in self.jobs if j['label'] == 'DFT-HOLD-GATE-' + key)
        if gate['state'] == 'running':
            gate['state'] = 'finished'
            next(j for j in self.jobs if j['state'] == 'queued')['state'] = 'running'

    def monitor(self):
        return {
            'LOCK': threading.RLock(), 'read_holds': lambda: self.records,
            'save_holds': lambda value: setattr(self, 'records', {k: dict(v) for k,v in value.items()}),
            'queue_data': self.queue_data, 'gate_status': self.gate_status,
            'command': self.command, 'gate_release': self.release,
            'submit_hold_gate': self.submit, 'GATE_PREFIX': 'DFT-HOLD-GATE-',
            'GATE_SCRIPT': 'pass', 'gate_file': lambda key: self.root / ('release-' + key),
            'HOLD_FILE': self.root / 'held.json',
        }


class HeldQueueOrderTests(unittest.TestCase):
    def test_promoted_job_runs_before_held_job_with_running_gate(self):
        with tempfile.TemporaryDirectory() as folder:
            queue = HeldQueue(folder, running_gate=True)
            order = held_queue_order(queue.monitor(), '2', ['1', '2'], position=1)
            self.assertEqual(order, ['2', '1'])
            self.assertEqual(queue.released, [queue.old_key])
            self.assertEqual(next(j for j in queue.jobs if j['id'] == '2')['state'], 'running')
            self.assertEqual(next(j for j in queue.jobs if j['id'] == '1')['state'], 'queued')
            self.assertEqual(next(j for j in queue.jobs if j['id'] == '91')['state'], 'queued')
            self.assertNotIn(queue.old_key, queue.records)
            self.assertEqual(len(queue.records), 1)

    def test_promoting_later_job_preserves_other_submissions(self):
        with tempfile.TemporaryDirectory() as folder:
            queue = HeldQueue(folder, running_gate=True)
            queue.jobs.append({'id': '3', 'state': 'queued', 'label': 'later',
                               'command': 'bands.x', 'directory': '/work'})
            order = held_queue_order(queue.monitor(), '3', ['1', '2', '3'], position=1)
            self.assertEqual(order, ['3', '1', '2'])
            self.assertEqual(next(j for j in queue.jobs if j['id'] == '3')['state'], 'running')
            self.assertEqual([j['id'] for j in queue.jobs if j['state'] == 'queued'],
                             ['91', '1', '2'])

    def test_queued_gate_moves_behind_promoted_job_without_replacement(self):
        with tempfile.TemporaryDirectory() as folder:
            queue = HeldQueue(folder, running_gate=False)
            order = held_queue_order(queue.monitor(), '2', ['1', '2'], position=1)
            self.assertEqual(order, ['2', '1'])
            self.assertEqual([j['id'] for j in queue.jobs if j['state'] == 'queued'], ['2', '90', '1'])
            self.assertEqual(queue.released, [])
            self.assertEqual(len(queue.records), 1)

    def test_stale_expected_order_does_not_change_queue(self):
        with tempfile.TemporaryDirectory() as folder:
            queue = HeldQueue(folder, running_gate=True)
            with self.assertRaisesRegex(ValueError, 'Hàng đợi đã thay đổi'):
                held_queue_order(queue.monitor(), '2', ['2', '1'], position=1)
            self.assertEqual(queue.calls, [])
            self.assertEqual(queue.released, [])


if __name__ == '__main__':
    unittest.main()
