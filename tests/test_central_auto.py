import json
import base64
import os
import pathlib
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
import urllib.error
import urllib.request
import ast
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from central_auto import BrowserAccess, MpiProcessHistory, PC_BACKGROUND_SCRIPTS, REBOOT_LABEL, console_notice, enqueue_reboot, install, measured_disk_usage, mpi_launcher_jobs, mpi_process_rows, partition_tsp_processes, patch_native_page, public_overview, python_process_jobs, script_uses_mpi, shared_mpi_rows, stop_terminal_process, terminal_process_jobs
from upgrade_auto import remove_push_limit
from upgrade_auto import shorten_push_scan


class NoticePresentationTests(unittest.TestCase):
    def test_python_mpi_script_and_child_launcher_share_one_job(self):
        script={'id':'P100','source':'process','state':'running','command':'python3 run.py',
                'directory':'/home/user/calc','elapsed':20,'mpi_related':True}
        with tempfile.TemporaryDirectory() as folder:
            proc=pathlib.Path(folder)
            (proc/'200').mkdir()
            (proc/'200'/'stat').write_text('200 (bash) S 100 0 0')
            launcher={'id':'M300','parent_pid':200,'command':'mpirun -np 8 pw.x',
                      'directory':'/home/user/calc','elapsed':8}
            rows=mpi_process_rows([script,launcher],[script],[],proc)
        self.assertEqual(len(rows),1)
        self.assertEqual((rows[0]['job_id'],rows[0]['pid'],rows[0]['ranks'],rows[0]['kind']),
                         ('P100','300',8,'launcher'))
        waiting=mpi_process_rows([script],[script],[])
        self.assertEqual((waiting[0]['job_id'],waiting[0]['ranks'],waiting[0]['kind']),
                         ('P100',None,'script'))
        self.assertEqual(shared_mpi_rows({'mpi':rows})[0]['directory'],'calc')

    def test_disk_used_excludes_reserved_blocks_and_reaches_overview(self):
        class Fs:
            f_frsize = 1024
            f_bsize = 1024
            f_blocks = 100
            f_bfree = 40
            f_bavail = 38
        disk = measured_disk_usage({'directory':'/calc','job_id':'4'}, lambda path: Fs())
        self.assertEqual(disk['used_bytes'], 60 * 1024)
        self.assertEqual(disk['available_bytes'], 38 * 1024)
        self.assertEqual(public_overview({'jobs':[], 'disk':disk})['disk']['used_bytes'], 60 * 1024)

    def test_terminal_command_hides_python_and_mpi_descendants(self):
        with tempfile.TemporaryDirectory() as folder:
            proc=pathlib.Path(folder)
            for pid,ppid in [(100,50),(101,100),(200,100),(300,200),(400,50)]:
                entry=proc/str(pid)
                entry.mkdir()
                fields=['S',str(ppid)]+['0']*18
                (entry/'stat').write_text(f'{pid} (process) '+' '.join(fields))
            jobs=[{'id':'P100','command':'python3 run.py','state':'running','elapsed':10,
                   'start_ticks':100,'mpi_related':False},
                  {'id':'P101','command':'python3 helper.py','state':'running','elapsed':9,
                   'start_ticks':101,'mpi_related':False},
                  {'id':'M300','command':'mpirun -np 8 pw.x','state':'running','elapsed':8,
                   'start_ticks':300,'mpi_related':True},
                  {'id':'M400','command':'mpirun -np 4 pw.x','state':'running','elapsed':7,
                   'start_ticks':400,'mpi_related':True}]
            visible=terminal_process_jobs(jobs,proc)
            self.assertEqual([job['id'] for job in visible],['P100','M400'])
            self.assertTrue(visible[0]['mpi_related'])

    def test_direct_mpi_launcher_is_discovered_without_tsp(self):
        with tempfile.TemporaryDirectory() as folder:
            proc=pathlib.Path(folder)
            (proc/'uptime').write_text('1000 0')
            process=proc/'999123'
            process.mkdir()
            (process/'cmdline').write_bytes(b'/usr/bin/mpirun\0-np\08\0pw.x\0')
            fields=['S','999001']+['0']*18
            fields[19]='100'
            (process/'stat').write_text('999123 (mpirun) '+' '.join(fields))
            with patch('central_auto.os.readlink',return_value='/home/pc/calc'),\
                 patch('central_auto.os.sysconf',return_value=100,create=True):
                jobs=mpi_launcher_jobs(proc,uid=proc.stat().st_uid)
            self.assertEqual(len(jobs),1)
            self.assertEqual((jobs[0]['id'],jobs[0]['parent_pid'],jobs[0]['directory']),
                             ('M999123',999001,'/home/pc/calc'))

    def test_native_monitor_preserves_tsp_controls_and_separates_submits(self):
        controls="const canBulk=j=>['queued','finished','held'].includes(j.state);"
        page=('<html><head></head><body>'
              '<button id="push-bell" class="refresh" type="button"></button>'
              '<details><summary>Dữ liệu gốc Task Spooler</summary><pre id="raw" tabindex="0"></pre></details></div></section>'
              "const bulkKey=j=>JSON.stringify([j.id,j.state,j.command,j.code,j.directory,j.label]);"
              "all.disabled=moving||editing||!visibleBulk.length||!!data?.queue_error;"
              "$('bulk-delete').disabled=moving||editing||!selectedJobs.size||!!data?.queue_error;"
              "$('bulk-delete-all').disabled=moving||editing||!data?.jobs.some(canBulk)||!!data?.queue_error;"
              "c.disabled=moving||editing||!!data?.queue_error;"
              "if(moving||editing||!data||data.queue_error)return;"
              "const tasks=(all?data.jobs.filter(canBulk):[...selectedJobs.values()])"
              "if(!tasks.length||!await confirmAction('Xóa '+tasks.length+(all?' tác vụ không chạy trên mọi trang?':' tác vụ đã chọn?')))return;"
              "try{for(const j of tasks){controlMessage('Đang xóa '+(removed+errors.length+1)+' / '+tasks.length+'…');try{\n const r=await fetch('/api/cancel',{method:'POST'"
              "const matching=data.jobs.map("
              "visibleBulk=rows.filter(canBulk)"
              "if(!data.queue_error){const current=new Map(data.jobs.map(j=>[j.id,j]));"
              "const signature=JSON.stringify([data.jobs,data.queue_error,"
              "data.jobs.length+' tác vụ · Tạm giữ: '"
              "addBulk(cell(tr,'Mã tác vụ',j.original_id?'#'+j.original_id:'#'+j.id,'id'),j);"
              "if(['running','queued','finished','held','hold_review'].includes(j.state)){makeCancel(o,j);"
              "else o.append(el('span','—','muted'));body.append(tr)"
              "d.jobs.filter(j=>state(j)===s).length);"
              +controls+
              'if(!editing&&!moving&&revision===orderRevision)render(payload)'
              'async function update(){}</body></html>')
        updated=patch_native_page(page)
        self.assertIsNotNone(updated)
        self.assertIn("const canBulk=j=>j.source==='process'?",updated)
        self.assertNotIn('id="job-sort"',updated)
        self.assertIn('/api/central-process-history',updated)
        self.assertIn('/api/central-process-rerun',updated)
        self.assertIn('makeTerminalCancel(o,j);makeTerminalRerun(o,j)',updated)
        self.assertIn('id="terminal-submits"',updated)
        self.assertIn('id="dft-console-home"',updated)
        self.assertLess(updated.index('id="dft-console-home"'),updated.index('id="push-bell"'))
        self.assertIn('/api/central-submits',updated)
        self.assertIn("const matching=[...terminalSubmitRows,...data.jobs].map(",updated)
        self.assertIn("j.source!=='process'&&['running','queued'",updated)
        self.assertIn('const renderTspCurrent=renderCurrent;',updated)
        self.assertIn("target.querySelector('.current-empty')?.remove()",updated)
        self.assertIn("full.replace(/^\\/home\\/[^/]+",updated)
        self.assertIn("diskLabel.textContent='Dung lượng'",updated)
        self.assertNotIn('disk-usage-detail',updated)
        self.assertNotIn('diskUsageDetail',updated)
        self.assertIn("renderGauge('temperature',sensor?.celsius,'°C',100)",updated)
        self.assertIn("renderGauge('disk',valid?100*used/total:null)",updated)
        self.assertEqual(patch_native_page(updated),None)

    def test_mpi_source_detection_and_two_week_history(self):
        with tempfile.TemporaryDirectory() as folder:
            root=pathlib.Path(folder)
            mpi=root/'simulate.py'
            plot=root/'plot.py'
            mpi.write_text('import subprocess\nsubprocess.run(["mpirun", "-np", "8", "pw.x"])\n')
            plot.write_text('import matplotlib.pyplot as plt\n# mpirun appears only in a comment\nplt.plot([1])\n')
            self.assertTrue(script_uses_mpi(mpi))
            self.assertFalse(script_uses_mpi(plot))
            job={'id':'P123','source':'process','state':'running','command':'python3 simulate.py',
                 'directory':str(root),'started_at':100,'start_ticks':1234,'mpi_related':True,
                 'argv':['python3','simulate.py','--case','1']}
            store=MpiProcessHistory(root)
            self.assertEqual(store.observe([job],now=1000),[])
            self.assertEqual(store.observe([],now=1002)[0]['state'],'finished')
            self.assertIsNone(store.observe([],now=1003)[0]['code'])
            old=store.observe([],now=1003)[0]
            self.assertEqual(store.finished(old['history_key'])['argv'],['python3','simulate.py','--case','1'])
            self.assertEqual(store.clear([old['history_key']]),1)
            self.assertEqual(store.observe([job],now=1004),[])
            self.assertEqual(store.observe([],now=1004),[])
            grouped={**job,'instances':[{'id':'P124','start_ticks':1240,'started_at':200},
                                        {'id':'P125','start_ticks':1250,'started_at':200}]}
            store.observe([grouped],now=1004)
            self.assertEqual(len(store.observe([],now=1005)),2)
            self.assertEqual(MpiProcessHistory(root).observe([],now=1005+14*86400+1),[])

    def test_stop_terminal_process_checks_identity_and_children(self):
        with tempfile.TemporaryDirectory() as folder:
            proc=pathlib.Path(folder)
            for pid,parent,ticks in ((100,1,111),(101,100,222),(102,1,333)):
                entry=proc/str(pid)
                entry.mkdir()
                fields=['S',str(parent)]+['0']*17+[str(ticks)]
                (entry/'stat').write_text(f'{pid} (python3) '+' '.join(fields))
            job={'id':'P100','source':'process','state':'running','start_ticks':111}
            with patch('central_auto.os.kill') as kill:
                self.assertEqual(stop_terminal_process(job,proc=proc,uid=proc.stat().st_uid),2)
                self.assertEqual([call.args[0] for call in kill.call_args_list],[100,101])
                with self.assertRaises(ProcessLookupError):
                    stop_terminal_process({**job,'start_ticks':999},proc=proc,uid=proc.stat().st_uid)
                with self.assertRaises(ValueError):
                    stop_terminal_process(job,excluded_pids=['100'],proc=proc,uid=proc.stat().st_uid)
                self.assertEqual(len(kill.call_args_list),2)

    def test_nested_tsp_processes_are_not_terminal_jobs(self):
        with tempfile.TemporaryDirectory() as folder:
            proc=pathlib.Path(folder)
            # TSP #9 runs Python 200, which launches a differently named Python 201 and MPI 202.
            for pid,parent in ((100,1),(200,100),(201,200),(202,201),(300,1)):
                entry=proc/str(pid)
                entry.mkdir()
                (entry/'stat').write_text(f'{pid} (task) '+' '.join(['S',str(parent)]+['0']*18))
            tsp=[{'id':'9','state':'running','pid':'100','command':'python3 submit.py','directory':'/calc'}]
            detected=[{'id':'P200','source':'process','state':'running','command':'python3 submit.py',
                       'directory':'/calc','start_ticks':1,'elapsed':10,
                       'instances':[{'id':'P200','start_ticks':1,'elapsed':10},
                                    {'id':'P300','start_ticks':2,'elapsed':8}], 'process_count':2},
                      {'id':'P201','source':'process','state':'running','command':'python3 nested.py',
                       'directory':'/other','start_ticks':3},
                      {'id':'M202','source':'process','state':'running','command':'mpirun -np 8 pw.x',
                       'directory':'/other','start_ticks':4}]
            free,managed=partition_tsp_processes(detected,tsp,proc)
            self.assertEqual([job['id'] for job in free],['P300'])
            self.assertEqual([job['id'] for job in managed],['P200','P201','M202'])
            self.assertEqual(free[0]['process_count'],1)

    def test_direct_python_jobs_are_named_and_grouped(self):
        with tempfile.TemporaryDirectory() as folder:
            proc=pathlib.Path(folder)
            (proc / 'uptime').write_text('1000.0 0.0')
            work=proc / 'calculation'
            work.mkdir()
            uid=proc.stat().st_uid
            for pid,script in [('999001','strain.py'),('999002','strain.py'),('999003','monitor.py'),
                               ('999004','autowifi.py'),('999005','autowifi-v2.py'),
                               ('999006','autowifi_v2.py')]:
                process=proc / pid
                process.mkdir()
                (process / 'cmdline').write_bytes(('python3\0'+script+'\0').encode())
                fields=['S']+['0']*19
                fields[19]='100'
                (process / 'stat').write_text(pid+' (python3) '+ ' '.join(fields))
            module_process=proc / '999007'
            module_process.mkdir()
            (module_process / 'cmdline').write_bytes(b'python3\0-m\0autowifi_v2\0')
            (module_process / 'stat').write_text('999007 (python3) '+ ' '.join(fields))
            with patch('central_auto.os.readlink',return_value=str(work)),\
                 patch('central_auto.os.sysconf',return_value=100,create=True):
                self.assertEqual(len(python_process_jobs(proc,uid=uid)),5)
                jobs=python_process_jobs(proc,uid=uid,exclude_names=PC_BACKGROUND_SCRIPTS)
            self.assertEqual(len(jobs),1)
            self.assertEqual(jobs[0]['command'],'python3 strain.py')
            self.assertEqual(jobs[0]['process_count'],2)
            self.assertEqual(jobs[0]['source'],'process')
            self.assertEqual(jobs[0]['elapsed'],999)
            self.assertEqual(jobs[0]['argv'],['python3','strain.py'])
            self.assertEqual(len(jobs[0]['instances']),2)
            self.assertTrue(all(item['argv']==['python3','strain.py'] for item in jobs[0]['instances']))

    def test_machine_name_and_short_separated_time(self):
        notice = console_notice({
            'job_id':7, 'code':0, 'directory':'/home/pc/DFT/PBE',
            'finished_at':'2026-12-07T10:04:37+09:00',
        }, True, 'PC')
        self.assertTrue(notice['title'].startswith('PC · Tác vụ #7'))
        self.assertIn('10:04 · 07/12/2026', notice['body'])
        self.assertNotIn('Hoàn tất', notice['body'])

    def test_push_scan_interval_is_reduced_once(self):
        source = 'def push_scan_loop():\n    while True:\n        scan()\n        time.sleep(2)\n'
        updated = shorten_push_scan(source)
        self.assertIn('time.sleep(1)', updated)
        self.assertEqual(shorten_push_scan(updated), updated)

    def test_admin_approves_named_device_and_can_revoke_it(self):
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            (root / '.central-admin.json').write_text('{"email":"linhnh.pt@gmail.com"}')
            access = BrowserAccess(root)
            admin_key = 'Bearer dftb1.' + 'A' * 43
            child_key = 'Bearer dftb1.' + 'B' * 43
            ticket = access.invite(ORIGIN,'linhnh.pt@gmail.com')
            self.assertEqual(access.redeem(ORIGIN,ticket,admin_key,'Admin'),(200,{'approved':True,'admin':True}))
            parent = access.digest(ORIGIN,admin_key)
            ticket = access.invite(ORIGIN,'linhnh.pt@gmail.com',parent)
            self.assertEqual(access.redeem(ORIGIN,ticket,child_key,'iPad phòng thí nghiệm')[0],202)
            child = access.digest(ORIGIN,child_key)
            self.assertIsNone(access.lookup(child))
            device = next(row for row in access.devices() if row['name']=='iPad phòng thí nghiệm')
            self.assertFalse(device['approved'])
            self.assertTrue(access.approve_device(device['code']))
            self.assertIsNotNone(access.lookup(child))
            self.assertTrue(access.revoke(device['code']))
            self.assertIsNone(access.lookup(child))

    def test_paired_requests_and_old_pending_cleanup(self):
        with tempfile.TemporaryDirectory() as folder:
            root=pathlib.Path(folder)
            (root / '.central-admin.json').write_text('{"email":"linhnh.pt@gmail.com"}')
            access=BrowserAccess(root)
            admin_key='Bearer dftb1.'+'A'*43
            child_key='Bearer dftb1.'+'B'*43
            access.redeem(ORIGIN,access.invite(ORIGIN,'linhnh.pt@gmail.com'),admin_key,'Admin')
            ticket=access.invite(ORIGIN,'linhnh.pt@gmail.com',access.digest(ORIGIN,admin_key),batch='f'*32)
            self.assertEqual(access.redeem(ORIGIN,ticket,child_key,'iPhone mới','e'*32)[0],410)
            self.assertEqual(access.redeem(ORIGIN,ticket,child_key,'iPhone mới','f'*32)[0],202)
            row=next(device for device in access.devices() if device['name']=='iPhone mới')
            self.assertEqual(row['batch'],'f'*32)
            self.assertGreater(row['created'],0)
            with patch('central_auto.time.time',return_value=time.time()+86401):
                self.assertEqual(access.purge_pending(),1)
            self.assertFalse(any(device['name']=='iPhone mới' for device in access.devices()))

ORIGIN = 'https://example.github.io'


class AutoConnectionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.temp.name)
        (self.root / '.central-users.json').write_text(json.dumps(['alice@example.com', 'bob@example.com']))

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def send(self, status, data, content_type='application/json'):
                body = data.encode()
                self.send_response(status)
                self.send_header('Content-Type', content_type)
                self.send_header('Content-Length', str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def central_auth(self):
                return self.headers.get('Origin') == ORIGIN and self.headers.get('Authorization') == 'Bearer legacy'

            def do_GET(self):
                if self.path == '/':
                    return self.send(200, '<!doctype html><html><head><title>Original</title></head><body><button id="original-action">Run</button><script>window.original=true</script></body></html>', 'text/html')
                if self.path == '/api/central-summary':
                    return self._central()
                self.central_verified = self.headers.get('Origin') == ORIGIN
                self.send(200 if self.central_auth() else 401, '{}')

            def do_POST(self):
                self.do_GET()

            def do_OPTIONS(self):
                self.send(404, '{}')

            def _central(self, preflight=False):
                self.send(204 if preflight else (200 if self.central_auth() else 401), '{}')

            def end_headers(self):
                if getattr(self, 'central_verified', False):
                    self.send_header('Access-Control-Allow-Origin', ORIGIN)
                    self.send_header('Vary', 'Origin')
                super().end_headers()

        self.subscriptions = []
        self.devices = {}
        def push_action(path, body):
            self.subscriptions.append((path, body))
            return 200, {'token': 'fixture-device-reference'}
        bindings = {
            'PUSH_PUBLIC': 'fixture-public-key',
            'PUSH_LOCK': threading.Lock(),
            'PUSH_STATE': {'devices':self.devices},
            'push_save': lambda: None,
            'push_delivery_once': lambda retry: list(self.devices),
            'push_action': push_action,
            'delivery_payload': lambda event, count, token, sub: {
                'web_push': 8030, 'token': token, 'notification': {'title': 'DFT', 'body': 'done'}},
        }
        if getattr(self, 'use_pc_payload', False):
            del bindings['delivery_payload']
            bindings['make_push_payload'] = lambda event, count, token: {'native': token}
        for name, value in bindings.items():
            binding = patch.object(sys.modules[__name__], name, value, create=True)
            binding.start()
            self.addCleanup(binding.stop)
        self.sample={'cpu': 48.2, 'threads': 96,
                     'disk': {'total_bytes': 1000, 'available_bytes': 400},
                     'jobs': [{'state': 'running'}]}
        install(Handler, self.root / 'monitor.py', ORIGIN,lambda: self.sample, 'test')
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.temp.cleanup()

    def request(self, path='/api/central-preferences', patch=None, user='alice@example.com', origin=ORIGIN, method=None, extra=None, body=None):
        headers = {'Origin': origin, 'Tailscale-User-Login': user, **(extra or {})}
        data = json.dumps(body).encode() if body is not None else None if patch is None else json.dumps({'patch': patch}).encode()
        if data:
            headers['Content-Type'] = 'application/json'
        req = urllib.request.Request(f'http://127.0.0.1:{self.server.server_port}' + path,
                                     data=data, headers=headers, method=method)
        try:
            response = urllib.request.urlopen(req)
        except urllib.error.HTTPError as error:
            response = error
        body = response.read()
        return response.status, dict(response.headers), json.loads(body) if body else None

    def test_token_free_data_and_real_summary(self):
        status, headers, data = self.request('/api/central-detail')
        self.assertEqual(status, 200)
        self.assertEqual(headers['Cache-Control'], 'no-store')
        status, _, data = self.request('/api/central-summary')
        self.assertEqual(status, 200)
        self.assertEqual(data['cpu'], 48.2)
        self.assertEqual(data['disk']['total_bytes'], 1000)
        self.assertEqual(data['counts']['running'], 1)
        self.assertNotIn('jobs', data)

    def test_public_overview_requires_no_session_and_is_read_only(self):
        path = '/api/central-overview'
        status, headers, data = self.request(path, user='')
        self.assertEqual(status, 200)
        self.assertEqual(headers['Access-Control-Allow-Origin'], ORIGIN)
        self.assertEqual(headers['Cache-Control'], 'no-store')
        self.assertEqual(data['schema'], 'dft-overview-v1')
        self.assertEqual((data['cpu'],data['counts']), (48.2, {'running':1,'queued':0}))
        self.assertEqual(self.request(path,user='',method='OPTIONS')[1]['Access-Control-Allow-Methods'], 'GET, OPTIONS')
        self.assertEqual(self.request(path,user='',body={'action':'cancel'})[0],405)
        self.assertEqual(self.request(path,user='',origin='https://other.example')[0],403)
        for private in ['/api/central-detail', '/api/central-summary', '/api/central-preferences', '/api/central-control']:
            self.assertEqual(self.request(private,user='')[0],401)
        sample = public_overview({'cpu': 'private', 'ram': {'used': 'private'}, 'cpu_temperature': {'source':'private'},
                                  'disk': {'mountpoint':'private'}, 'jobs':[{'state':'queued','command':'private'}],
                                  'queue_error':'private','updated':'private','mpi':['private']})
        self.assertNotIn('private',json.dumps(sample))
        self.assertTrue(sample['queue_error'])
        self.assertEqual(sample['counts'], {})
        self.assertTrue(public_overview({})['queue_error'])

    def test_live_folder_labels_match_head_jobs_and_exclude_private_fields(self):
        jobs = [
            {'state':'finished','directory':'/private/finished'},
            {'state':'running','directory':'/home/private/test/InSeCl (copy)/PBE/0.0 percent','command':'private'},
            {'state':'running','directory':'/private/other'},
            {'state':'queued','directory':r'C:\Users\private\mẫu mới\PBE'}
        ]
        sample = public_overview({'jobs':jobs})
        self.assertEqual(sample['folders'],{'running':'test/InSeCl (copy)/PBE/0.0 percent','queued':'mẫu mới/PBE'})
        self.assertEqual(sample['counts'],{'running':2,'queued':1})
        self.assertNotIn('private',json.dumps(sample))
        jobs[1]['directory'] = None
        jobs[3]['directory'] = '/shared/private/batch'
        self.assertEqual(public_overview({'jobs':jobs})['folders'],{'running':None,'queued':'batch'})
        self.assertEqual(public_overview({'jobs':jobs,'queue_error':'private'})['folders'],{})

    def test_opt_in_work_feed_preserves_order_and_revocation(self):
        from central_auto import shared_job_rows
        path = '/api/central-overview?work=1'
        self.sample['mpi']=[{'job_id':'P100','pid':'300','ranks':8,'elapsed':'12',
                             'command':'mpirun -np 8 pw.x','directory':'/home/private/calc',
                             'kind':'launcher'}]
        self.assertNotIn('work',self.request(path,user='')[2])
        self.assertNotIn('mpi',self.request(path,user='')[2])
        marker = self.root / '.central-share-work'
        marker.touch()
        self.assertTrue(self.request('/api/central-overview',user='')[2]['shared_work'])
        self.assertNotIn('work',self.request('/api/central-overview',user='')[2])
        status, headers, result = self.request(path,user='')
        self.assertEqual((status, headers['Cache-Control']), (200,'no-store'))
        self.assertEqual(result['work'][0]['state'],'running')
        self.assertEqual((result['mpi'][0]['job_id'],result['mpi'][0]['ranks'],result['mpi'][0]['directory']),
                         ('P100',8,'calc'))
        self.assertEqual(self.request(path,user='',body={'action':'cancel'})[0],405)
        self.assertEqual(self.request(path,user='',origin='https://another.example')[0],403)
        self.assertEqual(self.request('/api/central-control',user='')[0],401)
        marker.unlink()
        self.assertNotIn('work',self.request(path,user='')[2])
        self.assertNotIn('mpi',self.request(path,user='')[2])
        jobs = [{'id':'0','state':'finished','code':0,'elapsed':0,'directory':'/home/private/dự án/Si'},
                {'id':'12','state':'queued','command':'private command','label':'private'},
                {'id':'internal key','original_id':'4','state':'held','pid':18,'hold_key':'private'},
                {'id':'5','state':'queued','directory':'/private/calc'}]
        rows = shared_job_rows({'jobs':jobs})
        self.assertEqual([r['id'] for r in rows],['0','12','4','5'])
        self.assertEqual((rows[0]['directory'],rows[-1]['directory']),('dự án/Si','calc'))
        self.assertEqual((rows[0]['code'],rows[0]['elapsed']), (0,'0'))
        self.assertEqual(set(rows[0]),{'id','state','directory','code','elapsed'})
        self.assertNotIn('private',json.dumps(rows))
        self.assertEqual(shared_job_rows({'jobs':[]}),[])
        self.assertIsNone(shared_job_rows({'jobs':jobs,'queue_error':'bad'}))

    def test_manager_can_grant_a_mobile_session_and_revoke_the_family(self):
        from central_auto import BrowserAccess
        api = '/api/central-browser'
        def issue(key=None, origin=ORIGIN):
            return self.request(api,user='',origin=origin,extra={'Authorization':key} if key else {},body={'action':'invite'})
        def claim(ticket, key):
            return self.request(api,user='',extra={'Authorization':key},body={'action':'link','ticket':ticket})
        def read(key):
            return self.request('/api/central-detail',user='',extra={'Authorization':key})[0]
        self.assertEqual(issue()[0],401)
        self.assertEqual(issue('Bearer legacy','https://not-console.example')[0],403)
        parent='Bearer dftb1.' + 'P'*43
        child='Bearer dftb1.' + 'C'*43
        sibling='Bearer dftb1.' + 'S'*43
        a=issue('Bearer legacy')
        self.assertEqual(a[0],200)
        self.assertEqual(a[1]['Cache-Control'],'no-store')
        self.assertEqual(claim(a[2]['ticket'],parent)[0],200)
        ticket=issue(parent)[2]['ticket']
        pending=issue(parent)[2]['ticket']
        self.assertEqual(claim(ticket,child)[0],200)
        self.assertEqual(claim(ticket,child)[0],200)
        self.assertEqual(claim(ticket,sibling)[0],410)
        self.assertEqual(read(child),200)
        self.assertEqual(issue(child)[0],403)
        access=BrowserAccess(self.root)
        with access.connect() as db:
            code=db.execute('SELECT code FROM devices WHERE digest=?',(access.digest(ORIGIN,parent),)).fetchone()[0]
        self.assertTrue(access.revoke(code))
        self.assertEqual(read(parent),401)
        self.assertEqual(read(child),401)
        self.assertEqual(claim(pending,sibling)[0],410)

    def test_six_digit_code_expires_and_coadmin_can_grant(self):
        from central_auto import BrowserAccess
        (self.root / '.central-admin.json').write_text('{"email":"linhnh.pt@gmail.com"}')
        access=BrowserAccess(self.root)
        owner='Bearer dftb1.'+'A'*43
        child='Bearer dftb1.'+'B'*43
        grandchild='Bearer dftb1.'+'C'*43
        bootstrap=access.invite(ORIGIN,'linhnh.pt@gmail.com')
        self.assertEqual(access.redeem(ORIGIN,bootstrap,owner,'Desktop')[0],200)
        admin_digest=access.digest(ORIGIN,owner)
        access.invite(ORIGIN,'linhnh.pt@gmail.com',admin_digest,batch='f'*32,code='003719')
        self.assertEqual(access.redeem(ORIGIN,'003719',child,'iPad')[0],202)
        row=next(item for item in access.devices() if item['name']=='iPad')
        self.assertEqual(row['batch'],'f'*32)
        self.assertFalse(row['admin'])
        self.assertTrue(access.approve_device(row['code']))
        self.assertTrue(access.set_admin(row['code'],True))
        self.assertTrue(access.is_admin(access.digest(ORIGIN,child)))
        access.invite(ORIGIN,'linhnh.pt@gmail.com',access.digest(ORIGIN,child),code='920145')
        self.assertEqual(access.redeem(ORIGIN,'920145',grandchild,'iPhone')[0],202)
        self.assertTrue(access.set_admin(row['code'],False))
        with self.assertRaises(PermissionError):
            access.invite(ORIGIN,'linhnh.pt@gmail.com',access.digest(ORIGIN,child),code='111222')
        with access.connect() as db:
            db.execute('UPDATE invitations SET expires=? WHERE digest=?',
                       (int(time.time())-1,access.invitation_digest(ORIGIN,'920145')))
        self.assertEqual(access.redeem(ORIGIN,'920145','Bearer dftb1.'+'D'*43,'New')[0],410)
        self.assertEqual(access.redeem(ORIGIN,'003719',child,'iPad')[0],200)

    def test_duplicate_device_name_requires_rename_before_claim(self):
        (self.root / '.central-admin.json').write_text('{"email":"linhnh.pt@gmail.com"}')
        access=BrowserAccess(self.root)
        owner='Bearer dftb1.'+'A'*43
        first='Bearer dftb1.'+'B'*43
        second='Bearer dftb1.'+'C'*43
        access.redeem(ORIGIN,access.invite(ORIGIN,'linhnh.pt@gmail.com'),owner,'Desktop')
        parent=access.digest(ORIGIN,owner)
        access.redeem(ORIGIN,access.invite(ORIGIN,'linhnh.pt@gmail.com',parent),first,'iPad phòng thí nghiệm')
        ticket=access.invite(ORIGIN,'linhnh.pt@gmail.com',parent)
        self.assertEqual(access.redeem(ORIGIN,ticket,second,'  IPAD   phòng thí nghiệm  ')[0],409)
        self.assertEqual(access.redeem(ORIGIN,ticket,second,'iPad bên cạnh')[0],202)
        self.assertEqual([row['name'] for row in access.devices()].count('iPad bên cạnh'),1)

    def test_local_owner_on_a_monitor_without_tailnet_logins(self):
        (self.root / '.central-users.json').write_text('[]')
        api='/api/central-browser'
        response=self.request(api,user='',extra={'Authorization':'Bearer legacy'},body={'action':'invite'})
        key={'Authorization':'Bearer dftb1.' + 'T'*43}
        self.assertEqual(self.request(api,user='',extra=key,body={'action':'link','ticket':response[2]['ticket']})[0],200)
        self.assertEqual(self.request('/api/central-detail',user='',extra=key)[0],200)
        self.assertEqual(self.request('/api/central-detail',user=':local-monitor-owner:')[0],401)

    def test_user_origin_and_listener_are_required(self):
        self.assertEqual(self.request(user='mallory@example.com')[0], 401)
        self.assertEqual(self.request(user='')[0], 401)
        self.assertEqual(self.request(origin='https://attacker.example')[0], 401)
        original = self.server.server_address
        self.server.server_address = ('0.0.0.0', original[1])
        self.assertEqual(self.request()[0], 401)
        self.server.server_address = original

    def test_python_process_appears_beside_tsp_without_queue_control(self):
        process={'id':'P999001','source':'process','state':'running','command':'python3 strain.py',
                 'directory':'/home/pc/project','elapsed':83,'process_count':1,
                 'argv':['python3','strain.py','--secret','private']}
        with patch('central_auto.python_process_jobs',return_value=[process]):
            detail=self.request('/api/central-detail')[2]
            self.assertEqual(detail['jobs'][-1]['command'],process['command'])
            self.assertNotIn('argv',detail['jobs'][-1])
            native=self.request('/api/central-submits',user='')[2]
            self.assertNotIn('argv',native['jobs'][0])
            overview=self.request('/api/central-overview')[2]
            self.assertEqual(overview['counts']['running'],2)
            self.assertEqual(overview['folders']['running'],None)

    def test_process_history_delete_requires_exact_finished_row_and_origin(self):
        store=MpiProcessHistory(self.root)
        job={'id':'P8123','source':'process','state':'running','command':'python3 mpi.py',
             'directory':'/home/pc/work','elapsed':5,'start_ticks':123,'mpi_related':True}
        store.observe([job])
        finished=store.observe([])[0]
        keys={'keys':[finished['history_key']]}
        path='/api/central-process-history'
        self.assertEqual(self.request(path,origin='https://other.example',body=keys)[0],403)
        self.assertEqual(self.request(path,user='',body=keys)[0],403)
        status,_,result=self.request(path,body=keys)
        self.assertEqual((status,result['deleted']),(200,1))
        self.assertEqual(store.observe([job]),[])
        self.assertEqual(store.observe([]),[])
        self.assertEqual(self.request(path,body={'keys':['bad']})[0],400)
        other={**job,'id':'P8124','start_ticks':124}
        store.observe([other])
        second=store.observe([])[0]
        native_origin=f'http://127.0.0.1:{self.server.server_port}'
        status,_,result=self.request(path,user='',origin=native_origin,body={'keys':[second['history_key']]})
        self.assertEqual((status,result['deleted']),(200,1))

    def test_outside_tsp_finished_job_reruns_through_tsp(self):
        store=MpiProcessHistory(self.root)
        job={'id':'M8123','source':'process','state':'running','command':'mpirun -np 4 pw.x',
             'directory':str(self.root),'elapsed':5,'start_ticks':123,'mpi_related':True}
        store.observe([job])
        finished=store.observe([])[0]
        self.assertIsNotNone(store.finished(finished['history_key']))
        self.assertEqual(self.request('/api/central-process-rerun',body={'command':'rm -rf /'})[0],400)
        import types
        patches=[patch.object(sys.modules[__name__],name,value,create=True) for name,value in {
            'LOCK':threading.Lock(),
            'queue_data':lambda:([], '', '0/1', ''),
            'replay_argv':lambda task,info:['mpirun','-np','4','pw.x'],
            'replay_environment':lambda info,folder:{'PATH':'/usr/bin'},
            'tracked_env':lambda argv,env:env,
            'executable_in_folder':lambda exe,env,folder:True,
            'CACHE':{},
        }.items()]
        for item in patches:
            item.start()
            self.addCleanup(item.stop)
        result=types.SimpleNamespace(returncode=0,stdout='27\n',stderr='')
        with patch('central_auto.shutil.which',return_value='/usr/bin/tsp'),\
             patch('central_auto.subprocess.run',return_value=result) as submit:
            status,_,payload=self.request('/api/central-process-rerun',body={'history_key':finished['history_key']})
        self.assertEqual((status,payload['action'],payload['id']),(200,'rerun','27'))
        self.assertEqual(submit.call_args.args[0],['/usr/bin/tsp','-B','-L',str(self.root),'--','mpirun','-np','4','pw.x'])

    def test_reboot_submission_requires_access_and_uses_fixed_tsp_command(self):
        import types
        jobs=[]
        calls=[]
        def queue_data():
            return [dict(job) for job in jobs], '', '0/1', ''
        def command(*args):
            calls.append(args)
            jobs.append({'id':'31','label':REBOOT_LABEL,'state':'queued'})
            return types.SimpleNamespace(returncode=0,stdout='31\n',stderr='')
        with patch.dict(vars(sys.modules[__name__]),{'LOCK':threading.Lock(),'queue_data':queue_data,'command':command}),\
             patch('central_auto.shutil.which',side_effect=lambda name:'/usr/bin/'+name),\
             patch('central_auto.subprocess.run',return_value=types.SimpleNamespace(returncode=0)) as permission:
            path='/api/central-reboot'
            self.assertEqual(self.request(path,user='',body={'action':'enqueue'})[0],403)
            self.assertEqual(self.request(path,origin='https://other.example',body={'action':'enqueue'})[0],403)
            self.assertEqual(self.request(path,body={'action':'reboot now'})[0],409)
            permission.return_value.returncode=1
            self.assertEqual(self.request(path,body={'action':'enqueue'})[0],412)
            self.assertFalse(calls)
            permission.return_value.returncode=0
            status,_,payload=self.request(path,body={'action':'enqueue'})
            self.assertEqual((status,payload['id'],payload['delay_seconds']),(200,'31',15))
            self.assertEqual(permission.call_args.args[0],['/usr/bin/sudo','-n','-l','/usr/bin/systemctl','reboot'])
            self.assertEqual(calls[0][:6],('tsp','-B','-L',REBOOT_LABEL,'--','/bin/sh'))
            self.assertIn('sleep 15; exec /usr/bin/sudo -n /usr/bin/systemctl reboot',calls[0][-1])
            self.assertEqual(self.request(path,body={'action':'enqueue'})[0],409)
            self.assertEqual(len(calls),1)

    def test_reboot_submission_rejects_parallel_queue(self):
        with self.assertRaisesRegex(ValueError,'một slot'):
            enqueue_reboot(lambda:([], '', '1/2', ''),lambda *args:None,'/usr/bin/sudo','/usr/bin/systemctl')

    def test_shared_settings_merge_and_user_isolation(self):
        self.assertEqual(self.request(patch={'artOff': True})[0], 200)
        status, _, data = self.request(patch={'interval': 30})
        self.assertEqual(data, {'revision': 2, 'preferences': {'artOff': True, 'interval': 30}})
        self.assertEqual(self.request()[2], data)
        self.assertEqual(self.request(user='bob@example.com')[2]['preferences'], {})
        self.assertEqual(self.request(patch={'token': 'secret'})[0], 400)
        self.assertEqual(self.request(patch={'notice:pc': False, 'notice:truong': True})[2]['preferences']['notice:pc'], False)
        self.assertEqual(self.request(user='bob@example.com')[2]['preferences'], {})
        self.assertEqual(self.request(patch={'notice:../pc': False})[0], 400)
        self.assertEqual(self.request(patch={'interval': True})[0], 400)
        self.assertEqual(self.request(patch={'interval': 1})[0], 400)
        self.assertEqual(self.request()[2]['revision'], 3)

    def test_notification_switches_share_only_between_admins(self):
        (self.root / '.central-admin.json').write_text('{"email":"linhnh.pt@gmail.com"}')
        access=BrowserAccess(self.root)
        keys={name:'Bearer dftb1.'+letter*43 for name,letter in
              [('owner','A'),('coadmin','B'),('child','C'),('other','D')]}
        ticket=access.invite(ORIGIN,'linhnh.pt@gmail.com')
        self.assertEqual(access.redeem(ORIGIN,ticket,keys['owner'],'Admin')[0],200)
        parent=access.digest(ORIGIN,keys['owner'])
        for name in ('coadmin','child','other'):
            ticket=access.invite(ORIGIN,'linhnh.pt@gmail.com',parent)
            self.assertEqual(access.redeem(ORIGIN,ticket,keys[name],name)[0],202)
            row=next(row for row in access.devices() if row['name']==name)
            self.assertTrue(access.approve_device(row['code']))
            if name=='coadmin': self.assertTrue(access.set_admin(row['code'],True))
        def prefs(name,patch=None):
            return self.request(user='',extra={'Authorization':keys[name]},patch=patch)[2]['preferences']
        self.assertFalse(prefs('owner',{'notice:pc':False})['notice:pc'])
        self.assertFalse(prefs('coadmin')['notice:pc'])
        self.assertNotIn('notice:pc',prefs('child'))
        self.assertTrue(prefs('child',{'notice:pc':True})['notice:pc'])
        self.assertNotIn('notice:pc',prefs('other'))
        self.assertFalse(prefs('owner')['notice:pc'])
        self.assertFalse(prefs('coadmin')['notice:pc'])

    def test_owner_link_activates_one_revocable_browser(self):
        route = '/api/central-browser'
        access = BrowserAccess(self.root)
        auth = {'Authorization':'Bearer dftb1.'+'A'*43}
        other = {'Authorization':'Bearer dftb1.'+'B'*43}
        ticket = access.invite(ORIGIN,'alice@example.com')
        body = {'action':'link','ticket':ticket}
        self.assertEqual(self.request(route,user='',origin='https://wrong.invalid',extra=auth,body=body)[0],403)
        self.assertEqual(self.request(route,user='',body={'action':'pair'})[0],400)
        self.assertEqual(self.request(route,user='',extra=auth,body={'action':'link','ticket':'X'*43})[0],410)
        self.assertEqual(self.request('/api/central-detail',user='',extra=auth)[0],401)
        self.assertEqual(self.request(route,user='',extra=auth,body=body)[2],{'approved':True,'admin':False})
        self.assertEqual(self.request(route,user='',extra=auth,body=body)[0],200)
        self.assertEqual(self.request(route,user='',extra=other,body=body)[0],410)
        with access.connect() as db:
            code, = db.execute('SELECT code FROM devices').fetchone()
        for secret in (ticket,auth['Authorization'][7:]):
            self.assertNotIn(secret.encode(),access.database.read_bytes())
        self.assertEqual(self.request('/api/central-detail',user='',extra=auth)[0],200)
        self.assertEqual(self.request('/api/central-summary',user='',extra=auth)[2]['cpu'],48.2)
        self.assertEqual(self.request('/api/central-session',user='',extra=auth)[2]['mode'],'browser')
        self.assertEqual(self.request(route,user='',origin='https://wrong.invalid',extra=auth)[0],401)
        self.assertEqual(self.request('/api/central-push',user='',extra=auth,body={'subscription':{'endpoint':'fixture','keys':{}}})[0],200)
        self.assertEqual(len(self.subscriptions[-1][1]['subscription']['_dft_browser']),64)
        deliver = sys.modules[__name__].push_delivery_once
        self.devices.update(browser={'subscription':self.subscriptions[-1][1]['subscription']},native={'subscription':{}})
        self.assertEqual(set(deliver({})),{'browser','native'})
        self.assertTrue(access.revoke(code))
        self.assertEqual(self.request(route,user='',extra=auth,body=body)[0],410)
        self.assertEqual(deliver({}),['native'])
        self.assertEqual(self.request('/api/central-detail',user='',extra=auth)[0],401)
        self.assertEqual(self.request(route,user='',extra=auth)[0],401)

    def test_existing_session_survives_invitation_schema_upgrade(self):
        import sqlite3
        access = BrowserAccess(self.root)
        access.folder.mkdir()
        authorization = 'Bearer dftb1.'+'D'*43
        digest = access.digest(ORIGIN,authorization)
        db = sqlite3.connect(access.database)
        with db:
            db.execute('CREATE TABLE devices (digest TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL, login TEXT)')
            db.execute('INSERT INTO devices (digest,code,expires,login) VALUES (?,?,?,?)',(digest,'ABCD2345',1,'alice@example.com'))
        db.close()
        self.assertEqual(self.request('/api/central-detail',user='',extra={'Authorization':authorization})[0],200)
        access.invite(ORIGIN,'alice@example.com')
        self.assertEqual(access.lookup(digest)[0],'alice@example.com')

    def test_expired_invitation_and_unlisted_account(self):
        access = BrowserAccess(self.root)
        with self.assertRaises(ValueError):
            access.invite(ORIGIN,'unlisted@example.invalid')
        with patch('central_auto.time.time',return_value=10):
            ticket = access.invite(ORIGIN,'alice@example.com')
        self.assertEqual(access.redeem(ORIGIN,ticket,'Bearer dftb1.'+'C'*43)[0],410)

    def test_console_push_uses_approved_identity_and_the_existing_sender(self):
        route = '/api/central-push'
        self.assertEqual(self.request(route)[2], {'publicKey': 'fixture-public-key'})
        self.assertEqual(self.request(route, user='unapproved')[0], 401)
        subscription = {'endpoint':'https://example.invalid/fixture', 'keys':{}}
        self.assertEqual(self.request(route, origin='https://another.example', body={'subscription':subscription})[0], 401)
        self.assertFalse(self.subscriptions)
        self.assertEqual(self.request(route, body={'subscription': subscription})[2], {'registered': True})
        path, body = self.subscriptions[0]
        self.assertEqual(path, '/api/push/subscribe')
        native = sys.modules[__name__].delivery_payload
        event = {'job_id':0,'code':1,'directory':'/home/fixture/DFT/strain','serial':9,'history_id':11}
        notice = native(event,1,'fixture-reference',body['subscription'])
        self.assertEqual(notice['directory'],event['directory'])
        self.assertIn('#0',notice['title'])
        self.assertIn('mã 1',notice['title'])
        self.assertEqual(notice['history_id'],11)
        self.assertNotIn('fixture-reference',str(notice))
        self.assertEqual(native(event,1,'fixture-reference',subscription)['web_push'],8030)
        self.assertEqual(self.request(route,body={})[0],400)

    def test_overview_push_on_guest_iphone(self):
        route = '/api/central-overview-push'
        self.assertEqual(self.request(route,user='')[2], {'publicKey':'fixture-public-key'})
        self.assertNotEqual(self.request('/api/central-push',user='')[0], 200)
        def encoded(key):
            return base64.urlsafe_b64encode(key).decode().rstrip('=')
        keys = {'p256dh':encoded(bytes([4])+bytes(64)), 'auth':encoded(bytes(16))}
        sub = {'endpoint':'https://web.push.apple.com/fixture-1', 'keys':keys, '_dft_browser':'ignored'}
        def register(value):
            return self.request(route,user='',body={'subscription':value})
        self.assertEqual(register(sub)[2],{'registered':True})
        self.assertEqual(register(sub)[2],{'registered':True})
        self.assertEqual(len(self.devices),1)
        device = next(iter(self.devices.values()))['subscription']
        self.assertNotIn('_dft_browser',device)
        event = {'directory':'/home/private/Vật liệu/PBE','job_id':'42','code':0,'history_id':43,
                 'command':'private-command','finished_at':'2026-03-01T18:01:02+07:00','time':'2026-03-01T18:01:04+07:00'}
        deliver = sys.modules[__name__].delivery_payload
        payload = deliver(event,3,'private-token',device)
        self.assertTrue(payload['overview'])
        self.assertEqual(payload['directory'],'Vật liệu/PBE')
        self.assertEqual(payload['finished_at'],event['finished_at'])
        self.assertEqual(payload['job_id'],'42')
        self.assertNotIn('private', str(payload))
        large = deliver({**event,'directory':'/home/private/'+'"'*1800},3,'private-token',device)
        self.assertLess(len(json.dumps(large,ensure_ascii=False).encode()),3800)
        long_path = 'DFT/' + 'Đ'*680
        self.assertEqual(deliver({**event,'directory':long_path},3,'token',device)['directory'],long_path)
        self.assertEqual(self.request(route,origin='https://another.example',user='',body={'subscription':sub})[0],401)
        for bad in [{**sub,'endpoint':'https://example.invalid/fixture'},
                    {**sub,'endpoint':'https://web.push.apple.com:81/fixture'},
                    {**sub,'keys':{'p256dh':'bad','auth':'bad'}}]:
            self.assertEqual(register(bad)[0],400)
        self.assertEqual(register({**sub,'keys':{**keys,'auth':encoded(bytes([1])*16)}})[0],409)
        self.assertEqual(len(self.devices),1)
        for i in range(2,25):
            self.assertEqual(register({**sub,'endpoint':'https://web.push.apple.com/fixture-'+str(i)})[0],200)
        self.assertEqual(register({**sub,'endpoint':'https://web.push.apple.com/extra'})[0],200)
        self.assertEqual(len(self.devices),25)
        self.assertEqual(self.request('/api/central-control',user='')[0],401)

    def test_tsp_completion_time(self):
        from central_auto import completion_stamp
        from datetime import datetime
        exact = '2026-03-01T18:01:02+07:00'
        self.assertEqual(datetime.fromisoformat(completion_stamp('End time: ' + exact)),datetime.fromisoformat(exact))
        self.assertEqual(datetime.fromisoformat(completion_stamp('Start time: other\nEnd time: Sun Mar  1 18:01:02 2026')).hour,18)
        self.assertIsNone(completion_stamp('End time: invalid'))
        self.assertIsNone(completion_stamp('Start time: Sun Mar  1 18:01:02 2026'))

    def test_preflight_and_legacy_auth(self):
        status, headers, _ = self.request(method='OPTIONS', user='')
        self.assertEqual(status, 204)
        self.assertEqual(headers['Access-Control-Allow-Origin'], ORIGIN)
        self.assertEqual(self.request(method='OPTIONS', origin='https://attacker.example')[0], 403)
        self.assertEqual(self.request('/api/central-detail', user='', extra={'Authorization': 'Bearer legacy'})[0], 200)
        self.assertEqual(self.request(user='', extra={'Authorization': 'Bearer legacy'})[0], 401)

    def test_admin_gate_blocks_legacy_data_until_approved(self):
        (self.root / '.central-admin.json').write_text('{"email":"linhnh.pt@gmail.com"}')
        admin_key = 'Bearer dftb1.' + 'A' * 43
        child_key = 'Bearer dftb1.' + 'B' * 43
        access = BrowserAccess(self.root)
        self.assertEqual(self.request('/api/central-gate',user='')[2],{'locked':True})
        for path in ('/api/central-overview','/api/central-summary','/api/central-detail',
                     '/api/central-control','/api/central-overview-push'):
            self.assertNotEqual(self.request(path,user='',extra={'Authorization':'Bearer legacy'})[0],200,path)
        self.assertEqual(self.request('/api/central-devices',user='')[0],403)
        ticket = access.invite(ORIGIN,'linhnh.pt@gmail.com')
        self.assertEqual(access.redeem(ORIGIN,ticket,admin_key,'Admin'),(200,{'approved':True,'admin':True}))
        parent = access.digest(ORIGIN,admin_key)
        child_ticket = access.invite(ORIGIN,'linhnh.pt@gmail.com',parent)
        self.assertEqual(access.redeem(ORIGIN,child_ticket,child_key,'iPad')[0],202)
        self.assertEqual(self.request('/api/central-overview',user='',extra={'Authorization':child_key})[0],401)
        self.assertEqual(self.request('/api/central-devices',user='',extra={'Authorization':child_key})[0],403)
        device = next(row for row in access.devices() if row['name']=='iPad')
        self.assertEqual(self.request('/api/central-devices',user='',extra={'Authorization':admin_key},
                                      body={'action':'approve','code':device['code']})[0],200)
        self.assertEqual(self.request('/api/central-overview',user='',extra={'Authorization':child_key})[0],200)
        self.assertEqual(self.request('/api/central-detail',user='',extra={'Authorization':child_key})[0],200)
        self.assertEqual(self.request('/api/central-devices',user='',extra={'Authorization':admin_key})[0],200)
        self.assertEqual(self.request('/api/central-devices',user='',extra={'Authorization':child_key},
                                      body={'action':'revoke','code':device['code']})[0],403)
        self.assertEqual(self.request('/api/central-devices',user='',extra={'Authorization':admin_key},
                                      body={'action':'promote','code':device['code']})[0],200)
        self.assertEqual(self.request('/api/central-devices',user='',extra={'Authorization':child_key})[0],200)
        self.assertEqual(self.request('/api/central-devices',user='',extra={'Authorization':admin_key},
                                      body={'action':'demote','code':device['code']})[0],200)
        self.assertEqual(self.request('/api/central-devices',user='',extra={'Authorization':child_key})[0],403)
        self.assertEqual(self.request('/api/central-devices',user='',extra={'Authorization':admin_key},
                                      body={'action':'revoke','code':device['code']})[0],200)
        self.assertEqual(self.request('/api/central-overview',user='',extra={'Authorization':child_key})[0],401)
        second_ticket=access.invite(ORIGIN,'linhnh.pt@gmail.com',parent,batch='e'*32)
        access.redeem(ORIGIN,second_ticket,child_key,'Yêu cầu cũ','e'*32)
        with access.connect() as db:
            db.execute('UPDATE devices SET created=0 WHERE name=?',('Yêu cầu cũ',))
        self.assertEqual(self.request('/api/central-devices',user='',extra={'Authorization':admin_key},
                                      body={'action':'purge'})[2],{'deleted':1})

    def test_framing_only_changes_original_document(self):
        handler = self.server.RequestHandlerClass
        class Probe(handler):
            def __init__(self):
                self._headers_buffer = []
        probe = Probe()
        probe.request_version = 'HTTP/1.1'
        probe.path = '/'
        probe.send_header('X-Frame-Options', 'DENY')
        probe.send_header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'")
        headers = b''.join(probe._headers_buffer).decode()
        self.assertNotIn('X-Frame-Options', headers)
        self.assertIn("frame-ancestors 'self' " + ORIGIN, headers)
        self.assertIn("default-src 'none'", headers)
        probe._headers_buffer = []
        probe.path = '/api/central-detail'
        probe.send_header('X-Frame-Options', 'DENY')
        self.assertIn(b'X-Frame-Options: DENY', b''.join(probe._headers_buffer))

    def test_original_ui_scripts_remain_and_font_is_normalized(self):
        with urllib.request.urlopen(f'http://127.0.0.1:{self.server.server_port}/') as response:
            body = response.read()
            self.assertEqual(int(response.headers['Content-Length']), len(body))
            self.assertEqual(response.headers['Content-Security-Policy'], "frame-ancestors 'self' " + ORIGIN)
            self.assertIn(b'html body *{font-family:Arial,sans-serif', body)
            for selector, color in ((b'.tag.running{',b'#ae2537'),
                                    (b'.tag.queued,.tag.held,.tag.hold_review{',b'#825400'),
                                    (b'.tag.finished{',b'#16753c'),(b'.tag.failed{',b'#7337a0')):
                self.assertIn(selector + b'color:' + color, body)
            self.assertIn(b'<button id="original-action">Run</button>', body)
            self.assertIn(b'<script>window.original=true</script>', body)


class PcPushCompatibilityTests(unittest.TestCase):
    def test_pc_payload_adapter_and_public_registration(self):
        fixture = AutoConnectionTests('test_overview_push_on_guest_iphone')
        fixture.use_pc_payload = True
        fixture.setUp()
        try:
            self.check_pc_payload(fixture)
        finally:
            fixture.tearDown()
            fixture.doCleanups()

    def check_pc_payload(self, fixture):
        route = '/api/central-overview-push'
        self.assertEqual(fixture.request(route, user='')[0], 200)
        def encoded(key):
            return base64.urlsafe_b64encode(key).decode().rstrip('=')
        payload = {'subscription': {
            'endpoint':'https://web.push.apple.com/fixture',
            'keys':{'p256dh':encoded(bytes([4])+bytes(64)), 'auth':encoded(bytes(16))},
        }}
        self.assertEqual(fixture.request(route, user='', body=payload)[0], 200)
        fixture.devices['fixture'] = {'subscription': {
            **payload['subscription'], '_dft_console':ORIGIN, '_dft_overview':True,
        }}
        make_payload = sys.modules[__name__].make_push_payload
        notice = make_payload({'job_id':1, 'code':0, 'serial':2}, 1, 'fixture')
        self.assertIn('notification', notice)
        self.assertEqual(make_payload({}, 1, 'native'), {'native':'native'})


class InstallerTests(unittest.TestCase):
    def test_upgrader_removes_only_native_push_capacity_check(self):
        source = '''def push_action(path,body):
    devices = {}
    if path == '/api/push/subscribe':
        if len(devices)>=20: return 409,{'error':'Đã đạt giới hạn 20 thiết bị.'}
        return 200, {'registered': True}
    return 404, {'error':'Unknown action'}
'''
        updated = remove_push_limit(source)
        self.assertNotIn('len(devices)>=20', updated)
        self.assertIn("return 404, {'error':'Unknown action'}", updated)
        self.assertEqual(remove_push_limit(updated), updated)
        ast.parse(updated)

    monitor_source = '''# DFT_CENTRAL_V2
from pathlib import Path
SOURCE_FILE = Path(__file__)
CENTRAL_ORIGIN = 'https://example.github.io'
UI_VERSION = 'test'
def snapshot(): return {}
class Handler:
    def central_auth(self): return False
    def do_GET(self): pass
    def do_POST(self): pass
    def do_OPTIONS(self): pass
    def _central(self, preflight=False): pass
    def end_headers(self): pass
    def send_header(self, name, value): pass
    def send(self, *args, **kwargs): pass
print('monitor loaded')
'''
    def test_patch_backup_and_idempotent_update(self):
        with tempfile.TemporaryDirectory() as temp:
            monitor = pathlib.Path(temp) / 'monitor.py'
            source = self.monitor_source
            monitor.write_text(source)
            script = pathlib.Path(__file__).resolve().parents[1] / 'upgrade_auto.py'
            command = [sys.executable, '-B', str(script), '--file', str(monitor), '--user', 'alice@example.com']
            result = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            ast.parse(monitor.read_text())
            self.assertEqual(monitor.with_name('monitor.py.auto-backup').read_text(), source)
            run = subprocess.run([sys.executable, '-B', str(monitor)], capture_output=True, text=True)
            self.assertEqual(run.returncode, 0, run.stderr)
            self.assertIn('monitor loaded', run.stdout)
            link = subprocess.run([sys.executable,'-B',str(monitor.with_name('central_auto.py')),'link'],
                                  capture_output=True,encoding='utf-8',env={**os.environ,'PYTHONIOENCODING':'utf-8'})
            self.assertEqual(link.returncode,0,link.stderr)
            self.assertRegex(link.stdout.splitlines()[-1],r'^https://ginhust[.]github[.]io/dft-central/#connect=truong[.][A-Za-z0-9_-]{43}$')
            updated = monitor.read_text()
            repeated = subprocess.run(command, capture_output=True, text=True)
            self.assertEqual(repeated.returncode, 0, repeated.stderr)
            self.assertEqual(monitor.read_text(), updated)
            second = monitor.parent / 'second'
            second.mkdir()
            clean = second / 'monitor.py'
            clean.write_text(source)
            bundle = script.with_name('dft-monitor-update.pyz')
            install_bundle = subprocess.run([sys.executable,'-B',str(bundle),'--file',str(clean)],
                                            stdin=subprocess.DEVNULL,capture_output=True)
            self.assertEqual(install_bundle.returncode,0,install_bundle.stderr)
            self.assertEqual(json.loads(clean.with_name('.central-users.json').read_text()),[])
            self.assertEqual(clean.with_name('central_auto.py').read_text(encoding='utf-8'),
                             script.with_name('central_auto.py').read_text(encoding='utf-8'))

    def test_bundle_resumes_with_existing_module_and_preserves_access(self):
        import zipfile
        root = pathlib.Path(__file__).resolve().parents[1]
        bundle = root / 'dft-monitor-update.pyz'
        with zipfile.ZipFile(bundle) as archive:
            module = archive.read('central_auto.py')
        for existing, expected in [(module, 'central_auto'), (b'raise RuntimeError("old module")\n', 'dft_console_auto_2')]:
            with self.subTest(expected=expected), tempfile.TemporaryDirectory() as temp:
                folder = pathlib.Path(temp)
                monitor = folder / 'monitor.py'
                monitor.write_text(self.monitor_source)
                backup = folder / 'monitor.py.auto-backup'
                backup.write_bytes(monitor.read_bytes())
                old_module = folder / 'central_auto.py'
                old_module.write_bytes(existing)
                reserved = folder / 'dft_console_auto.py'
                reserved.write_bytes(b'# Reserved by another app\n')
                users = folder / '.central-users.json'
                users.write_bytes(b'[ "existing@example.org" ]\n')
                command = [sys.executable, '-B', str(bundle), '--file', str(monitor), '--control-link', 'pc']
                invoke = dict(capture_output=True, encoding='utf-8', env={**os.environ, 'PYTHONIOENCODING':'utf-8'})
                def run_installer():
                    result = subprocess.run(command, **invoke)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    self.assertIn('/#manage=pc.', result.stdout)
                run_installer()
                self.assertIn(f'from {expected} import install as ', monitor.read_text())
                self.assertEqual((folder / (expected + '.py')).read_bytes(), module)
                first = monitor.read_bytes()
                run_installer()
                self.assertEqual(monitor.read_bytes(), first)
                if expected != 'central_auto':
                    (folder / (expected + '.py')).write_bytes(b'# Previously installed extension\n')
                    run_installer()
                    self.assertEqual((folder / (expected + '.py')).read_bytes(), module)
                started = subprocess.run([sys.executable, '-B', str(monitor)], **invoke)
                self.assertEqual(started.returncode, 0, started.stderr)
                self.assertEqual(old_module.read_bytes(), existing)
                self.assertEqual(reserved.read_bytes(), b'# Reserved by another app\n')
                self.assertEqual(backup.read_text(), self.monitor_source)
                self.assertEqual(users.read_bytes(), b'[ "existing@example.org" ]\n')



if __name__ == '__main__':
    unittest.main()
