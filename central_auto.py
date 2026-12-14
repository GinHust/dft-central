"""Optional extension for an existing V2 monitor behind Tailscale Serve.

No new HTTP service. Only an exact allowed Origin and an explicitly allowed
Tailscale user can use identity authentication. The monitor MUST bind loopback.
"""
import ast
import base64
import hashlib
import ipaddress
import json
import math
import os
import pathlib
import re
import secrets
import shlex
import signal
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import zipfile
from contextlib import closing, contextmanager
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit


AUTO_UPDATE_URL = 'https://ginhust.github.io/dft-central/dft-monitor-update.pyz'
AUTO_UPDATE_INTERVAL = 15 * 60


def auto_update_once(root, source_file, fetch=None, run=None, restart=None):
    """Apply a reviewed Console package on truong, then restart this monitor."""
    if fetch is None:
        def fetch(url):
            with urllib.request.urlopen(url, timeout=12) as response:
                data = response.read(1_000_001)
            if len(data) > 1_000_000:
                raise ValueError('Gói monitor vượt quá giới hạn kích thước.')
            return data
    if run is None:
        run = subprocess.run
    if restart is None:
        restart = os.execv
    package = fetch(AUTO_UPDATE_URL)
    digest = hashlib.sha256(package).hexdigest()
    state = root / '.dft-console-auto-update.sha256'
    if state.exists() and state.read_text(encoding='ascii').strip() == digest:
        return False
    with tempfile.TemporaryDirectory(dir=root) as folder:
        archive = pathlib.Path(folder) / 'dft-monitor-update.pyz'
        archive.write_bytes(package)
        with zipfile.ZipFile(archive) as bundle:
            if set(bundle.namelist()) != {'__main__.py', 'upgrade_auto.py', 'central_auto.py'}:
                raise ValueError('Gói monitor có nội dung không hợp lệ.')
            for name in ('__main__.py', 'upgrade_auto.py', 'central_auto.py'):
                ast.parse(bundle.read(name).decode('utf-8'), filename=name)
            remote_extension = bundle.read('central_auto.py')
        current = pathlib.Path(__file__).read_bytes()
        result = run([sys.executable, str(archive), '--file', str(source_file)],
                     capture_output=True, text=True, timeout=45, check=False)
        if result.returncode:
            raise RuntimeError((result.stderr or result.stdout or 'Cập nhật monitor thất bại.')[-1000:])
        print('DFT monitor updated:', result.stdout.strip(), flush=True)
        temporary = state.with_suffix('.tmp')
        temporary.write_text(digest + '\n', encoding='ascii')
        os.replace(temporary, state)
        if remote_extension != current:
            try:
                restart(sys.executable, [sys.executable, '-u', *sys.argv])
            except Exception:
                state.unlink(missing_ok=True)
                raise
    return True


def allowed_users(root):
    try:
        values = json.loads((root / '.central-users.json').read_text())
        return {s.strip().casefold() for s in values if isinstance(s, str) and s.strip()} if isinstance(values, list) else set()
    except (OSError, ValueError):
        return set()


# This principal is only granted by the local operator or the machine's management key.
LOCAL_OPERATOR = ':local-monitor-owner:'


def admin_email(root):
    try:
        value = json.loads((root / '.central-admin.json').read_text())['email']
        return value.strip().casefold() if isinstance(value, str) else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def admin_locked(root):
    return (root / '.central-admin.json').exists()


class BrowserAccess:
    """Durable browser sessions and short-lived, owner-issued enrollment links."""
    def __init__(self, root):
        self.root = root
        self.folder = root / '.central-browsers'
        self.database = self.folder / 'devices.sqlite3'

    @contextmanager
    def connect(self):
        self.folder.mkdir(mode=0o700, exist_ok=True)
        db = sqlite3.connect(self.database, timeout=3)
        try:
            with db:
                db.execute('CREATE TABLE IF NOT EXISTS devices (digest TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL, login TEXT)')
                columns = {row[1] for row in db.execute('PRAGMA table_info(devices)')}
                if 'name' not in columns:
                    db.execute("ALTER TABLE devices ADD COLUMN name TEXT NOT NULL DEFAULT 'Thiết bị cũ'")
                if 'approved' not in columns:
                    db.execute('ALTER TABLE devices ADD COLUMN approved INTEGER NOT NULL DEFAULT 1')
                if 'admin' not in columns:
                    db.execute('ALTER TABLE devices ADD COLUMN admin INTEGER NOT NULL DEFAULT 0')
                if 'batch' not in columns:
                    db.execute('ALTER TABLE devices ADD COLUMN batch TEXT')
                if 'created' not in columns:
                    db.execute('ALTER TABLE devices ADD COLUMN created INTEGER NOT NULL DEFAULT 0')
                db.execute('CREATE TABLE IF NOT EXISTS invitations (digest TEXT PRIMARY KEY, login TEXT NOT NULL, expires INTEGER NOT NULL, claimed_by TEXT)')
                invite_columns = {row[1] for row in db.execute('PRAGMA table_info(invitations)')}
                if 'batch' not in invite_columns:
                    db.execute('ALTER TABLE invitations ADD COLUMN batch TEXT')
                db.execute('CREATE TABLE IF NOT EXISTS code_attempts (id INTEGER PRIMARY KEY CHECK (id=1), until INTEGER NOT NULL, failures INTEGER NOT NULL)')
                db.execute('CREATE TABLE IF NOT EXISTS delegations (ticket TEXT PRIMARY KEY, parent TEXT NOT NULL, child TEXT UNIQUE)')
                yield db
        finally:
            db.close()

    @staticmethod
    def digest(origin, authorization):
        if not re.fullmatch(r'Bearer dftb1\.[A-Za-z0-9_-]{43}', authorization):
            return None
        return hashlib.sha256((origin + '\n' + authorization).encode()).hexdigest()

    @staticmethod
    def invitation_digest(origin, ticket):
        return hashlib.sha256((origin + '\ninvite\n' + ticket).encode()).hexdigest()

    def invite(self, origin, login, parent=None, batch='', code=None):
        if login != LOCAL_OPERATOR and login != admin_email(self.root) and login not in allowed_users(self.root):
            raise ValueError('Tài khoản chưa được cấu hình trên monitor.')
        if not isinstance(batch,str) or (batch and not re.fullmatch(r'[a-f0-9]{32}',batch)):
            raise ValueError('Nhóm cấp quyền không hợp lệ.')
        if code is not None and (not isinstance(code,str) or not re.fullmatch(r'[0-9]{6}',code)):
            raise ValueError('Mã cấp quyền phải có 6 số.')
        ticket = code if code is not None else secrets.token_urlsafe(32)
        now = int(time.time())
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            if parent:
                owner = db.execute('SELECT login,admin FROM devices WHERE digest=?', (parent,)).fetchone()
                child = db.execute('SELECT 1 FROM delegations WHERE child=?', (parent,)).fetchone()
                if not owner or owner[0] != login or (child and not owner[1]):
                    raise PermissionError()
            db.execute('DELETE FROM invitations WHERE expires<=? AND claimed_by IS NULL', (now,))
            db.execute('DELETE FROM delegations WHERE child IS NULL AND ticket NOT IN (SELECT digest FROM invitations)')
            digest = self.invitation_digest(origin, ticket)
            db.execute('INSERT INTO invitations (digest,login,expires,claimed_by,batch) VALUES (?,?,?,NULL,?)', (digest, login, now+(120 if code is not None else 600),batch or None))
            if parent:
                db.execute('INSERT INTO delegations VALUES (?,?,NULL)', (digest, parent))
        return ticket

    def redeem(self, origin, ticket, authorization, name='', batch=''):
        device = self.digest(origin, authorization)
        if not admin_email(self.root) and not name:
            name = 'Thiết bị ' + hashlib.sha256(authorization.encode()).hexdigest()[:8]
        numeric=isinstance(ticket,str) and re.fullmatch(r'[0-9]{6}',ticket)
        if not device or not isinstance(ticket,str) or not (numeric or re.fullmatch(r'[A-Za-z0-9_-]{43}', ticket)) or not isinstance(name,str) or not 1 <= len(name.strip()) <= 64 or not isinstance(batch,str) or (batch and not re.fullmatch(r'[a-f0-9]{32}',batch)):
            return 400, {'error':'Liên kết không hợp lệ.'}
        digest = self.invitation_digest(origin, ticket)
        unavailable = 410, {'error':'Liên kết đã hết hạn hoặc đã được sử dụng.'}
        now = int(time.time())
        if not self.database.is_file():
            return unavailable
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            display_name=' '.join(name.split())
            name_key=display_name.casefold()
            if numeric:
                attempts=db.execute('SELECT until,failures FROM code_attempts WHERE id=1').fetchone()
                if attempts and attempts[0]>now and attempts[1]>=20:
                    return 429, {'error':'Quá nhiều lần nhập sai. Thử lại sau.'}
            invite = db.execute('SELECT login,expires,claimed_by,batch FROM invitations WHERE digest=?',(digest,)).fetchone()
            if numeric and (not invite or invite[1]<=now):
                count=attempts[1]+1 if attempts and attempts[0]>now else 1
                db.execute('INSERT OR REPLACE INTO code_attempts VALUES (1,?,?)',(attempts[0] if attempts and attempts[0]>now else now+120,count))
            if not invite or (not numeric and invite[3] != (batch or None)) or (invite[1]<=time.time() and invite[2] != device) or (invite[0] != LOCAL_OPERATOR and invite[0] != admin_email(self.root) and invite[0] not in allowed_users(self.root)):
                return unavailable
            login, _, claimed, _ = invite
            if numeric:
                batch=invite[3] or ''
            parent = db.execute('SELECT parent FROM delegations WHERE ticket=?',(digest,)).fetchone()
            if parent and not db.execute('SELECT 1 FROM devices WHERE digest=? AND login=?',(parent[0],login)).fetchone():
                return unavailable
            if claimed:
                status = db.execute('SELECT approved,admin FROM devices WHERE digest=? AND login=?',(device,login)).fetchone()
                if claimed != device or not status:
                    return unavailable
                if not status[0]:
                    if any(' '.join(other.split()).casefold()==name_key for (other,) in
                           db.execute('SELECT name FROM devices WHERE digest<>?',(device,))):
                        return 409, {'error':'Tên thiết bị đã được sử dụng. Hãy đổi tên.'}
                    db.execute('UPDATE devices SET name=? WHERE digest=?',(display_name,device))
                return (200, {'approved':True,'admin':bool(status[1])}) if status[0] else (202, {'approved':False})
            else:
                if db.execute('SELECT 1 FROM devices WHERE digest=?',(device,)).fetchone():
                    return 409, {'error':'Phiên trình duyệt đã tồn tại.'}
                if any(' '.join(other.split()).casefold()==name_key for (other,) in
                       db.execute('SELECT name FROM devices')):
                    return 409, {'error':'Tên thiết bị đã được sử dụng. Hãy đổi tên.'}
                while True:
                    code = ''.join(secrets.choice('ABCDEFGHJKLMNPQRSTUVWXYZ23456789') for _ in range(8))
                    if not db.execute('SELECT 1 FROM devices WHERE code=?',(code,)).fetchone():
                        break
                approved = 0 if parent and admin_email(self.root) else 1
                is_admin = int(bool(admin_email(self.root) and not parent and login == admin_email(self.root)))
                db.execute('INSERT INTO devices (digest,code,expires,login,name,approved,admin,batch,created) VALUES (?,?,0,?,?,?,?,?,?)',
                           (device,code,login,display_name,approved,is_admin,batch or None,now))
                db.execute('UPDATE delegations SET child=? WHERE ticket=?',(device,digest))
                db.execute('UPDATE invitations SET claimed_by=? WHERE digest=?',(device,digest))
        return (202, {'approved':False}) if parent and admin_email(self.root) else (200, {'approved':True,'admin':bool(is_admin)})

    def lookup(self, digest):
        if not digest or not self.database.is_file():
            return None
        with self.connect() as db:
            row = db.execute('SELECT login,expires FROM devices WHERE digest=? AND approved=1',(digest,)).fetchone()
        if admin_locked(self.root) and row and row[0] != admin_email(self.root):
            return None
        if row and (row[0] == LOCAL_OPERATOR or row[0] == admin_email(self.root) or row[0] in allowed_users(self.root) or (row[0] is None and row[1] > time.time())):
            return row
        return None

    def pending(self, digest):
        if not digest or not self.database.is_file():
            return False
        with self.connect() as db:
            return db.execute('SELECT 1 FROM devices WHERE digest=? AND approved=0',(digest,)).fetchone() is not None

    def is_admin(self, digest):
        if not self.lookup(digest):
            return False
        with self.connect() as db:
            return db.execute('SELECT 1 FROM devices WHERE digest=? AND admin=1',(digest,)).fetchone() is not None

    def devices(self):
        with self.connect() as db:
            return [{'code':code,'name':name,'approved':bool(approved),'admin':bool(admin),'primary':bool(admin and not delegated),
                     'batch':batch,'created':created}
                    for code,name,approved,admin,batch,created,delegated in db.execute(
                        'SELECT d.code,d.name,d.approved,d.admin,d.batch,d.created,EXISTS(SELECT 1 FROM delegations WHERE child=d.digest) FROM devices d ORDER BY d.approved,d.name,d.created DESC')]

    def set_admin(self, code, enabled):
        with self.connect() as db:
            return db.execute('UPDATE devices SET admin=? WHERE code=? AND approved=1 AND digest IN (SELECT child FROM delegations)',
                              (int(enabled),code)).rowcount == 1

    def purge_pending(self, older_than=86400):
        cutoff=int(time.time())-older_than
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            digests=[row[0] for row in db.execute('SELECT digest FROM devices WHERE approved=0 AND created<=?',(cutoff,))]
            for digest in digests:
                db.execute('DELETE FROM invitations WHERE digest IN (SELECT ticket FROM delegations WHERE child=?)',(digest,))
                db.execute('DELETE FROM delegations WHERE child=?',(digest,))
                db.execute('DELETE FROM devices WHERE digest=? AND approved=0',(digest,))
            return len(digests)

    def approve_device(self, code):
        with self.connect() as db:
            return db.execute('UPDATE devices SET approved=1 WHERE code=? AND approved=0 AND digest IN (SELECT child FROM delegations)',(code,)).rowcount == 1

    def approve(self, code, login):
        if login not in allowed_users(self.root):
            return False
        with self.connect() as db:
            return db.execute('UPDATE devices SET login=? WHERE code=? AND login IS NULL AND expires>?',
                              (login,code,int(time.time()))).rowcount == 1

    def revoke(self, code):
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT digest FROM devices WHERE code=?',(code,)).fetchone()
            if not row:
                return False
            device = (row[0],)
            db.execute('DELETE FROM invitations WHERE digest IN (SELECT ticket FROM delegations WHERE parent=?)',device)
            db.execute('DELETE FROM devices WHERE digest IN (SELECT child FROM delegations WHERE parent=?)',device)
            db.execute('DELETE FROM delegations WHERE parent=? OR child=?',(row[0],row[0]))
            db.execute('DELETE FROM devices WHERE digest=?',device)
            return True


def folder_label(directory):
    """Show the project path below home, or just the folder for other absolute paths."""
    if not isinstance(directory, str):
        return None
    path = directory.strip().replace('\\', '/').rstrip('/')
    relative = re.sub(r'^(?:(?:[A-Za-z]:)?/(?:home|Users)/[^/]+|/root|~)(?:/|$)', '', path)
    if relative.startswith('/') or re.match(r'^[A-Za-z]:', relative) or '..' in relative.split('/'):
        relative = relative.rsplit('/', 1)[-1]
    relative = '/'.join(part for part in relative.split('/') if part not in ('', '.', '..'))
    return re.sub(r'[\x00-\x1f\x7f]', ' ', relative) or None


def completion_stamp(info):
    match = re.search(r'^[ \t]*End time:[ \t]*([^\r\n]+)', info, re.M | re.I)
    if not match:
        return None
    value = match[1].strip()
    try:
        try:
            stamp = datetime.fromisoformat(value)
        except ValueError:
            stamp = parsedate_to_datetime(value)
        return stamp.astimezone().isoformat(timespec='seconds')
    except (ValueError, TypeError, OverflowError, OSError):
        return None


def console_notice(event, guest, machine=''):
    # An overview subscriber gets the same project label exposed during execution.
    # Absolute paths belong to the authenticated inbox. Never include a command.
    job = event.get('job_id', event.get('id'))
    code = event.get('code')
    path = event.get('directory')
    path = folder_label(path) if guest else path
    path = re.sub(r'[\x00-\x1f\x7f]', ' ', str(path or ''))
    result = 'kết thúc' if code is None else 'hoàn thành' if str(code) == '0' else 'gặp lỗi (mã ' + str(code) + ')'
    title = (machine + ' · ' if machine else '') + ('Tác vụ #' + str(job) if job is not None else 'Tác vụ') + ' ' + result
    finished = event.get('finished_at')
    observed = event.get('time')
    body = [path] if path else []
    stamp = finished or observed
    if stamp:
        try:
            body.append(datetime.fromisoformat(str(stamp).replace('Z', '+00:00')).strftime('%H:%M · %d/%m/%Y'))
        except ValueError:
            body.append(str(stamp))
    message = {'title':title, 'body':'\n'.join(body), 'overview':guest,
            'history_id':event.get('history_id'), 'serial':event.get('serial'),
            'job_id':job, 'code':code, 'directory':path, 'finished_at':finished, 'time':observed}
    def size():
        return len(json.dumps(message, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))
    if size() > 3700:
        # Older workers read body; newer ones build it from the structured fields.
        short_path = '…/' + path[-72:] if len(path) > 76 else path
        message['body'] = '\\n'.join(filter(None, [short_path, body[-1] if stamp else '']))
    if size() > 3700:
        # Preserve the calculation folder at the end of unusually long paths.
        message['directory'] = ''
        budget = max(0, 3700 - size() - 8)
        # Quotes and backslashes can double the serialized size.
        tail = path.encode('utf-8')[-(budget // 2):] if budget >= 2 else b''
        message['directory'] = '…/' + tail.decode('utf-8', 'ignore')
    return message


def overview_folders(jobs):
    folders = {}
    for job in jobs:
        if not isinstance(job, dict):
            continue
        state = job.get('state')
        if state in ('running', 'queued') and state not in folders:
            folders[state] = folder_label(job.get('directory'))
            if len(folders) == 2:
                break
    return folders


def public_overview(sample):
    """Publish measured values, queue totals and the first folder label in each active state."""
    def number(value):
        return value if type(value) in (int, float) and math.isfinite(value) else None

    def readings(section, fields):
        values = sample.get(section)
        if not isinstance(values, dict):
            values = {}
        return {key: number(values.get(key)) for key in fields}

    jobs = sample.get('jobs')
    available = isinstance(jobs, list) and not sample.get('queue_error')
    return {
        'schema': 'dft-overview-v1',
        'cpu': number(sample.get('cpu')),
        'threads': number(sample.get('threads')),
        'ram': readings('ram', ('used', 'total', 'percent')),
        'cpu_temperature': readings('cpu_temperature', ('celsius',)),
        'disk': readings('disk', ('available_bytes', 'free_bytes', 'used_bytes', 'total_bytes')),
        'queue_error': not available,
        'folders': overview_folders(jobs) if available else {},
        'counts': {state: sum(isinstance(job, dict) and job.get('state') == state for job in jobs)
                   for state in ('running', 'queued')} if available else {}
    }


def measured_disk_usage(disk, statvfs=None):
    """Attach actual used blocks; f_bavail excludes reserved blocks and overstates usage."""
    if not isinstance(disk, dict) or not disk.get('directory'):
        return disk
    try:
        fs = (statvfs or os.statvfs)(disk['directory'])
        block = fs.f_frsize or fs.f_bsize
        if fs.f_blocks > 0 and block > 0:
            return {**disk, 'total_bytes': fs.f_blocks * block,
                    'free_bytes': max(fs.f_bfree, 0) * block,
                    'used_bytes': max(fs.f_blocks - fs.f_bfree, 0) * block,
                    'available_bytes': max(fs.f_bavail, 0) * block}
    except (OSError, ValueError, KeyError):
        pass
    return disk


def shared_job_rows(sample):
    """Return queue order and calculation results from the very same TSP snapshot."""
    if sample.get('queue_error') or not isinstance(sample.get('jobs'), list):
        return None
    rows = []
    for job in sample['jobs']:
        if not isinstance(job, dict):
            continue
        state = job.get('state')
        if state not in ('queued', 'running', 'held', 'hold_review', 'finished'):
            continue
        # A held row can be keyed by an internal hold identifier. Show its original TSP ID.
        job_id = job.get('original_id', job.get('id'))
        elapsed = str(job.get('elapsed') or '') if job.get('elapsed') != 0 else '0'
        row={'id':str(job_id) if re.fullmatch(r'(?:[0-9]+|[PM][0-9]+)', str(job_id)) else None,
             'state':state, 'directory':folder_label(job.get('directory')),
             'code':job.get('code') if type(job.get('code')) is int else None,
             'elapsed':elapsed if re.fullmatch(r'[0-9]+(?:[.:][0-9]+)*[smhd]?', elapsed) else None}
        if job.get('source')=='process':
            row.update(source='process',command=job.get('command'))
        rows.append(row)
    return rows


def shared_mpi_rows(sample):
    """Share live MPI details only with the existing work-sharing feed."""
    rows=[]
    for item in sample.get('mpi') or []:
        if not isinstance(item,dict):
            continue
        rows.append({key:item.get(key) for key in ('job_id','pid','ranks','elapsed','command','kind')}
                    | {'directory':folder_label(item.get('directory'))})
    return rows


PC_BACKGROUND_SCRIPTS = frozenset({'autowifi.py', 'autowifi-v2.py', 'autowifi_v2.py'})


def python_process_jobs(proc=pathlib.Path('/proc'), monitor_file=None, uid=None, exclude_names=()):
    """List current user's real Python scripts without inventing TSP control IDs."""
    try:
        if uid is None:
            uid=os.getuid()
        uptime=float((proc / 'uptime').read_text().split()[0])
        tick_rate=os.sysconf('SC_CLK_TCK')
        folders=(path for path in proc.iterdir() if path.name.isdecimal())
    except (OSError, ValueError, AttributeError):
        return []
    groups={}
    for folder in folders:
        try:
            if folder.stat().st_uid!=uid or int(folder.name)==os.getpid():
                continue
            with (folder / 'cmdline').open('rb') as stream:
                args=[os.fsdecode(arg) for arg in stream.read(16384).split(b'\0') if arg]
            if not args or not re.fullmatch(r'(?:python|pypy)(?:[0-9]+(?:\.[0-9]+)?)?',pathlib.Path(args[0]).name.casefold()):
                continue
            index=1
            while index<len(args) and args[index] in ('-u','-B','-O','-OO','-I','-E','-s','-S'):
                index+=1
            if index>=len(args) or args[index] in ('-c','-'):
                continue
            cwd=pathlib.Path(os.readlink(folder / 'cwd')).resolve()
            if args[index]=='-m' and index+1<len(args):
                module=args[index+1]
                if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_.]*',module) or module.split('.')[0] in ('pip','pytest','http','venv','ensurepip','ipykernel'):
                    continue
                if module.casefold() in {name.removesuffix('.py').replace('-', '_') for name in exclude_names}:
                    continue
                label='python3 -m '+module
                identity='module:'+module
                mpi_related=module=='mpi4py' or module.startswith('mpi4py.')
            else:
                script=pathlib.Path(args[index])
                if script.suffix.lower() not in ('.py','.pyw','.pyz'):
                    continue
                script=(cwd / script).resolve() if not script.is_absolute() else script.resolve()
                if script.name.casefold() in exclude_names:
                    continue
                if monitor_file and script==pathlib.Path(monitor_file).resolve():
                    continue
                if script.name.startswith('.monitor-') or script.name in ('monitor.py','central_auto.py','upgrade_auto.py'):
                    continue
                if script.parts[:2] in (('/', 'usr'),('/', 'opt'),('/', 'etc'),('/', 'var')):
                    continue
                try:
                    label='python3 '+str(script.relative_to(cwd))
                except ValueError:
                    label='python3 '+script.name
                identity=str(script)
                mpi_related=script_uses_mpi(script)
            stat=(folder / 'stat').read_text()
            fields=stat[stat.rfind(')')+2:].split()
            if len(fields)<20 or fields[0] in ('Z','X'):
                continue
            elapsed=max(0,int(uptime-int(fields[19])/tick_rate))
            key=(str(cwd),identity)
            row=groups.get(key)
            if row:
                row['process_count']+=1
                row['elapsed']=max(row['elapsed'],elapsed)
                row['instances'].append({'id':'P'+folder.name,'elapsed':elapsed,'start_ticks':int(fields[19]),
                                         'started_at':int(time.time()-elapsed),'argv':args})
            else:
                groups[key]={'id':'P'+folder.name,'source':'process','state':'running',
                             'command':label,'directory':str(cwd),'elapsed':elapsed,'process_count':1,
                             'started_at':int(time.time()-elapsed),'start_ticks':int(fields[19]),
                             'mpi_related':mpi_related,
                             'argv':args,
                             'instances':[{'id':'P'+folder.name,'elapsed':elapsed,'start_ticks':int(fields[19]),
                                           'started_at':int(time.time()-elapsed),'argv':args}]}
        except (OSError, ValueError, IndexError, UnicodeError):
            continue
    return sorted(groups.values(),key=lambda row:(-row['elapsed'],row['command'],row['id']))


_mpi_source_cache = {}
_mpi_command = re.compile(r'(?<![\w.-])(?:mpirun|mpiexec|mpiexec\.hydra|srun)(?![\w.-])', re.I)


def script_uses_mpi(script):
    """Recognize scripts that launch MPI or import mpi4py; ignore comments and plot-only scripts."""
    try:
        stat=script.stat()
        if stat.st_size > 2_000_000 or not stat.st_size:
            return False
        key=(str(script),stat.st_mtime_ns,stat.st_size)
        if key in _mpi_source_cache:
            return _mpi_source_cache[key]
        tree=ast.parse(script.read_text(encoding='utf-8-sig'))
        used=False
        has_mpi_string=any(_mpi_command.search(node.value) for node in ast.walk(tree)
                           if isinstance(node,ast.Constant) and isinstance(node.value,str))
        for node in ast.walk(tree):
            if isinstance(node,ast.Import) and any(alias.name=='mpi4py' or alias.name.startswith('mpi4py.') for alias in node.names):
                used=True
            elif isinstance(node,ast.ImportFrom) and node.module and (node.module=='mpi4py' or node.module.startswith('mpi4py.')):
                used=True
            elif isinstance(node,ast.Call):
                target=node.func
                name=target.attr if isinstance(target,ast.Attribute) else target.id if isinstance(target,ast.Name) else ''
                if name in ('run','Popen','call','check_call','check_output','system','popen','execv','execvp','spawnv','spawnvp'):
                    used=has_mpi_string or used
        if len(_mpi_source_cache)>512:
            _mpi_source_cache.clear()
        _mpi_source_cache[key]=used
        return used
    except (OSError,SyntaxError,UnicodeError,ValueError):
        return False


def mpi_launcher_jobs(proc=pathlib.Path('/proc'),uid=None):
    """Capture direct MPI launcher runs that were not started through Python or TSP."""
    try:
        uid=os.getuid() if uid is None else uid
        uptime=float((proc / 'uptime').read_text().split()[0])
        tick_rate=os.sysconf('SC_CLK_TCK')
        folders=(path for path in proc.iterdir() if path.name.isdecimal())
    except (OSError,ValueError,AttributeError):
        return []
    jobs=[]
    for folder in folders:
        try:
            if folder.stat().st_uid!=uid:
                continue
            args=[os.fsdecode(arg) for arg in (folder/'cmdline').read_bytes()[:16384].split(b'\0') if arg]
            if not args or pathlib.Path(args[0]).name.casefold() not in ('mpirun','mpiexec','mpiexec.hydra','srun'):
                continue
            stat=(folder/'stat').read_text()
            fields=stat[stat.rfind(')')+2:].split()
            if len(fields)<20 or fields[0] in ('Z','X'):
                continue
            cwd=os.readlink(folder/'cwd')
            elapsed=max(0,int(uptime-int(fields[19])/tick_rate))
            jobs.append({'id':'M'+folder.name,'source':'process','state':'running','command':' '.join(args[:12]),
                         'directory':cwd,'elapsed':elapsed,'process_count':1,'started_at':int(time.time()-elapsed),
                         'start_ticks':int(fields[19]),'mpi_related':True,'parent_pid':int(fields[1]),'argv':args})
        except (OSError,ValueError,IndexError,UnicodeError):
            continue
    return jobs


def terminal_process_jobs(jobs, proc=pathlib.Path('/proc')):
    """Show only the outermost tracked command, not processes it launches."""
    owners={int(instance['id'][1:]):job for job in jobs
            for instance in (job.get('instances') or [job])
            if re.fullmatch(r'[PM][0-9]+',str(instance.get('id','')))}
    parents={}
    def parent(pid):
        if pid not in parents:
            try:
                stat=(proc/str(pid)/'stat').read_text()
                fields=stat[stat.rfind(')')+2:].split()
                parents[pid]=int(fields[1])
            except (OSError,ValueError,IndexError):
                parents[pid]=0
        return parents[pid]
    def root(pid):
        current=pid
        seen={pid}
        outer=pid
        for _ in range(64):
            current=parent(current)
            if current<=1 or current in seen:
                break
            seen.add(current)
            if current in owners:
                outer=current
        return outer
    roots={pid:root(pid) for pid in owners}
    mpi_roots={roots[pid] for pid,job in owners.items() if job.get('mpi_related')}
    visible=[]
    for job in jobs:
        instances=[instance for instance in (job.get('instances') or [job])
                   if int(instance['id'][1:])==roots.get(int(instance['id'][1:]))]
        if not instances:
            continue
        first=instances[0]
        inherited=any(int(instance['id'][1:]) in mpi_roots for instance in instances)
        if 'instances' not in job and inherited==bool(job.get('mpi_related')):
            visible.append(job)
            continue
        row={**job,**{key:first[key] for key in ('id','started_at','start_ticks') if key in first},
             'instances':instances,'process_count':len(instances),
             'elapsed':max(instance.get('elapsed',0) for instance in instances),
             'mpi_related':inherited}
        visible.append(row)
    return visible


def partition_tsp_processes(detected, existing, proc=pathlib.Path('/proc')):
    """Split mixed Python groups by whether their actual parent chain reaches a TSP PID."""
    roots={int(job['pid']) for job in existing if isinstance(job,dict) and
           job.get('state')=='running' and str(job.get('pid','')).isdecimal() and int(job['pid'])>1}
    parents={}

    def parent(pid):
        if pid not in parents:
            try:
                stat=(proc/str(pid)/'stat').read_text()
                fields=stat[stat.rfind(')')+2:].split()
                parents[pid]=int(fields[1]) if len(fields)>=2 and fields[0] not in ('Z','X') else 0
            except (OSError,ValueError,IndexError):
                parents[pid]=0
        return parents[pid]

    def owned(identifier):
        if not re.fullmatch(r'[PM][0-9]+',str(identifier)):
            return False
        current=int(identifier[1:])
        seen=set()
        for _ in range(64):
            if current in roots:
                return True
            if current<=1 or current in seen:
                break
            seen.add(current)
            current=parent(current)
        return False

    unmanaged=[]
    managed=[]
    for job in detected:
        instances=job.get('instances') or [job]
        groups={False:[],True:[]}
        for instance in instances:
            groups[owned(instance.get('id'))].append(instance)
        for is_managed,target in ((False,unmanaged),(True,managed)):
            selected=groups[is_managed]
            if not selected:
                continue
            if 'instances' not in job:
                target.append(job)
                continue
            first=selected[0]
            target.append({**job,'id':first['id'],'start_ticks':first['start_ticks'],
                           'started_at':first.get('started_at',job.get('started_at')),
                           'instances':selected,'process_count':len(selected),
                           'elapsed':max(instance.get('elapsed',0) for instance in selected)})
    return unmanaged,managed


def mpi_process_rows(detected, visible, native_mpi, proc=pathlib.Path('/proc')):
    """Link MPI launchers to the outer terminal command without making extra jobs."""
    owners={int(instance['id'][1:]):job for job in visible
            for instance in (job.get('instances') or [job])
            if re.fullmatch(r'[PM][0-9]+',str(instance.get('id','')))}
    known={str(row.get('pid')) for row in native_mpi if isinstance(row,dict)}
    rows=[]
    linked={str(row.get('job_id')) for row in native_mpi if isinstance(row,dict)}
    for launcher in detected:
        if not str(launcher.get('id','')).startswith('M') or launcher['id'][1:] in known:
            continue
        parent=int(launcher.get('parent_pid') or 0)
        owner=owners.get(int(launcher['id'][1:]))
        seen=set()
        for _ in range(64):
            if owner or parent<=1 or parent in seen:
                break
            seen.add(parent)
            owner=owners.get(parent)
            if owner:
                break
            try:
                stat=(proc/str(parent)/'stat').read_text()
                parent=int(stat[stat.rfind(')')+2:].split()[1])
            except (OSError,ValueError,IndexError):
                break
        if not owner:
            continue
        linked.add(str(owner['id']))
        ranks=re.search(r'(?:^|\s)(?:-np|-n|--np)(?:\s+|=)(\d+)',launcher['command'])
        rows.append({'pid':launcher['id'][1:],'job_id':owner['id'],
                     'directory':launcher['directory'],'elapsed':str(launcher['elapsed']),
                     'job_elapsed':str(owner.get('elapsed') or launcher['elapsed']),
                     'command':launcher['command'],'ranks':int(ranks[1]) if ranks else None,
                     'kind':'launcher'})
    for job in visible:
        if (str(job.get('id','')).startswith('P') and job.get('state')=='running' and
                job.get('mpi_related') and str(job['id']) not in linked):
            rows.append({'pid':job['id'][1:],'job_id':job['id'],
                         'directory':job.get('directory'),'elapsed':str(job.get('elapsed') or 0),
                         'command':job.get('command'),'ranks':None,'kind':'script'})
    return rows


MANUAL_GATE_PREFIX = 'DFT-MANUAL-GATE-'
REBOOT_LABEL = 'DFT-REBOOT'
REBOOT_GRACE_SECONDS = 15


def enqueue_reboot(queue_data, run, sudo, systemctl):
    """Submit one fixed reboot command behind the existing one-slot TSP queue."""
    jobs, _, slots, error = queue_data()
    if error or not re.fullmatch(r'\d+/1', slots or ''):
        raise ValueError('Hàng đợi TSP phải đọc được và có một slot trước khi hẹn khởi động lại.')
    if any(job.get('label') == REBOOT_LABEL and job.get('state') in ('running', 'queued', 'held') for job in jobs):
        raise ValueError('Máy đã có lệnh khởi động lại trong hàng đợi.')
    command = 'sleep ' + str(REBOOT_GRACE_SECONDS) + '; exec ' + shlex.quote(sudo) + ' -n ' + shlex.quote(systemctl) + ' reboot'
    result = run('tsp', '-B', '-L', REBOOT_LABEL, '--', '/bin/sh', '-c', command)
    job_id = (result.stdout or '').strip()
    if result.returncode or not re.fullmatch(r'[0-9]+', job_id):
        raise RuntimeError('TSP từ chối nạp lệnh khởi động lại: ' + (result.stderr or result.stdout or 'không trả về ID')[:200])
    return job_id
MANUAL_GATE_SCRIPT = ('import pathlib,sys,time; p=pathlib.Path(sys.argv[1]); '
                      'exec("while not p.exists(): time.sleep(0.2)")')


def visible_queued_ids(native_ids, queue_data):
    """Match the native control UI while keeping the internal manual gate in TSP."""
    current = native_ids()
    jobs, _, _, error = queue_data()
    if error:
        raise ValueError('Không xác nhận được hàng đợi TSP: ' + error)
    gates = {str(job['id']) for job in jobs
             if str(job.get('label', '')).startswith(MANUAL_GATE_PREFIX)}
    return [job_id for job_id in current if str(job_id) not in gates]


def held_queue_order(monitor, job_id, expected, position=None, other=None):
    """Move a queued TSP job across a held job without releasing the hold.

    An active hold gate occupies the only TSP slot. When work is promoted above
    it, install a second gate immediately before the held job, arrange the
    queued work, and only then release the old gate. The promoted work runs
    first; the replacement gate continues to protect the held job.
    """
    with monitor['LOCK']:
        records = monitor['read_holds']()
        gates = [(key, rec) for key, rec in records.items() if rec.get('mode') == 'gate']
        if len(gates) != 1:
            raise ValueError('Không xác nhận được đúng một job đang tạm giữ.')
        key, record = gates[0]
        jobs, _, slots, error = monitor['queue_data']()
        if error or not re.fullmatch(r'\d+/1', slots or ''):
            raise ValueError(error or 'Hàng đợi phải có một slot.')
        target, gate = monitor['gate_status'](key, record, jobs)
        if not target or not gate:
            raise ValueError('Chốt tạm giữ đã thay đổi. Hãy làm mới hàng đợi.')
        queued = [str(item['id']) for item in jobs if item['state'] == 'queued']
        logical = [item for item in queued if item != gate['id']]
        if logical != expected or job_id not in logical or job_id == target['id']:
            raise ValueError('Hàng đợi đã thay đổi. Hãy làm mới.')
        desired = logical.copy()
        index = desired.index(job_id)
        if other is not None:
            if other not in desired or other == job_id:
                raise ValueError('Tác vụ hoán đổi không hợp lệ.')
            second = desired.index(other)
            desired[index], desired[second] = desired[second], desired[index]
        else:
            if type(position) is not int or not 1 <= position <= len(desired):
                raise ValueError('Vị trí không hợp lệ.')
            desired.insert(position - 1, desired.pop(index))
        if desired == logical:
            return desired

        def arrange(current, wanted):
            for i, item in enumerate(wanted):
                j = current.index(item)
                while j > i:
                    observed, _, _, fault = monitor['queue_data']()
                    pending = [str(row['id']) for row in observed if row['state'] == 'queued']
                    if fault or pending != current:
                        raise ValueError('Hàng đợi thay đổi khi sắp xếp. Hãy làm mới.')
                    left, right = current[j - 1], current[j]
                    result = monitor['command']('tsp', '-U', left + '-' + right)
                    if result.returncode:
                        raise ValueError('TSP từ chối hoán đổi vị trí.')
                    current[j - 1], current[j] = current[j], current[j - 1]
                    j -= 1
            observed, _, _, fault = monitor['queue_data']()
            pending = [str(row['id']) for row in observed if row['state'] == 'queued']
            if fault or pending != wanted:
                raise ValueError('Không xác nhận được thứ tự mới. Hãy làm mới.')

        if gate['state'] == 'queued':
            physical = desired.copy()
            physical.insert(physical.index(target['id']), gate['id'])
            arrange(queued, physical)
            observed, _, _, fault = monitor['queue_data']()
            checked, _ = monitor['gate_status'](key, record, observed)
            if fault or not checked:
                raise ValueError('Chưa xác nhận được chốt tạm giữ sau khi đổi thứ tự.')
            return desired

        if desired.index(target['id']) == 0:
            arrange(queued, desired)
            return desired

        # The old gate is running. Prepare the replacement while it still
        # prevents the held job from starting.
        new_key = 'H' + secrets.token_hex(8)
        new_record = {'mode': 'gate', 'phase': 'installing',
                      'task': dict(record['task']), 'scope': record['scope']}
        records[new_key] = new_record
        monitor['save_holds'](records)
        new_id = None
        old_released = False
        try:
            submit = monitor.get('submit_hold_gate', subprocess.run)
            result = submit(
                ['tsp', '-B', '-L', monitor['GATE_PREFIX'] + new_key, '--',
                 sys.executable, '-c', monitor['GATE_SCRIPT'], str(monitor['gate_file'](new_key))],
                cwd=str(monitor['HOLD_FILE'].parent), stdin=subprocess.DEVNULL,
                capture_output=True, text=True, timeout=8)
            new_id = result.stdout.strip()
            if result.returncode or not re.fullmatch(r'\d+', new_id):
                raise ValueError('Không tạo được chốt mới: ' + (result.stderr or result.stdout)[:200])
            new_record['gate_id'] = new_id
            monitor['save_holds'](records)
            current = queued + [new_id]
            wanted = desired.copy()
            wanted.insert(wanted.index(target['id']), new_id)
            arrange(current, wanted)
            observed, _, _, fault = monitor['queue_data']()
            checked, replacement = monitor['gate_status'](new_key, new_record, observed)
            if fault or not checked or not replacement:
                raise ValueError('Chốt mới chưa nằm ngay trước job tạm giữ.')
            new_record['phase'] = 'gated'
            monitor['save_holds'](records)
            monitor['gate_release'](key)
            old_released = True
            records = monitor['read_holds']()
            records.pop(key, None)
            monitor['save_holds'](records)
            return desired
        except Exception:
            if old_released:
                # The replacement now protects the target; do not undo it.
                raise
            # Restore the original physical order before removing the
            # uncommitted gate. If TSP changed externally, keep both gates
            # blocking work for inspection rather than risk starting a hold.
            if new_id is not None and re.fullmatch(r'\d+', new_id):
                observed, _, _, fault = monitor['queue_data']()
                pending = [str(row['id']) for row in observed if row['state'] == 'queued']
                if fault or set(pending) != set(queued + [new_id]):
                    raise
                arrange(pending, queued + [new_id])
                monitor['gate_release'](new_key)
                monitor['command']('tsp', '-r', new_id)
            records = monitor['read_holds']()
            records.pop(new_key, None)
            monitor['save_holds'](records)
            raise


def manual_gate_step(queue_data, run, root, busy, python=sys.executable):
    """Keep a real TSP slot occupied ahead of queued work while a terminal job runs.

    The gate is a TSP job, so ordinary queue IDs and controls remain untouched.
    A release file makes recovery possible after the monitor restarts.
    """
    jobs, _, slots, error = queue_data()
    if error or not re.fullmatch(r'\d+/\d+', slots or ''):
        raise RuntimeError('Không đọc được hàng đợi TSP: ' + (error or slots or 'không có số slot'))
    if slots.split('/')[1] != '1':
        result = run('tsp', '-S', '1')
        if result.returncode:
            raise RuntimeError('Không đặt được hàng đợi TSP về một slot: ' + result.stderr[:200])
        jobs, _, slots, error = queue_data()
        if error or not re.fullmatch(r'\d+/1', slots or ''):
            raise RuntimeError('Chưa xác nhận được hàng đợi TSP một slot.')

    def release_file(job):
        key = job.get('label', '')[len(MANUAL_GATE_PREFIX):]
        if not re.fullmatch(r'[0-9a-f]{16}', key):
            raise RuntimeError('Nhãn chốt TSP không hợp lệ.')
        return root / ('.dft-manual-gate-' + key)

    gates = [job for job in jobs if str(job.get('label', '')).startswith(MANUAL_GATE_PREFIX)]
    active = [job for job in gates if job['state'] in ('running', 'queued')]
    for job in [item for item in gates if item['state'] == 'finished'][:4]:
        release_file(job).unlink(missing_ok=True)
        # Remove only our finished bookkeeping jobs, never a user calculation.
        run('tsp', '-r', job['id'])
    if not busy:
        for job in active:
            release_file(job).touch(mode=0o600, exist_ok=True)
            if job['state'] == 'queued':
                run('tsp', '-r', job['id'])
        return 'released' if active else 'idle'

    # A previously released gate may still appear as running for one poll.
    # It cannot be relied on to hold a newly detected terminal job.
    active = [job for job in active if not release_file(job).exists()]

    if not active:
        key = secrets.token_hex(8)
        marker = root / ('.dft-manual-gate-' + key)
        marker.unlink(missing_ok=True)
        result = run('tsp', '-B', '-L', MANUAL_GATE_PREFIX + key, '--',
                     python, '-c', MANUAL_GATE_SCRIPT, str(marker))
        if result.returncode or not re.fullmatch(r'\d+', result.stdout.strip()):
            raise RuntimeError('Không tạo được chốt TSP: ' + (result.stderr or result.stdout)[:200])
        jobs, _, _, error = queue_data()
        if error:
            raise RuntimeError('Không kiểm tra được chốt TSP vừa tạo: ' + error)
        active = [job for job in jobs if job.get('label') == MANUAL_GATE_PREFIX + key
                  and job['state'] in ('running', 'queued')]
        if not active:
            raise RuntimeError('Chốt TSP vừa tạo không còn trong hàng đợi.')

    # If other jobs were already queued, move the gate in front by adjacent swaps.
    gate = active[0]
    if gate['state'] == 'queued':
        queued = [job['id'] for job in jobs if job['state'] == 'queued']
        while gate['id'] in queued and queued.index(gate['id']) > 0:
            previous = queued[queued.index(gate['id']) - 1]
            result = run('tsp', '-U', gate['id'] + '-' + previous)
            if result.returncode:
                raise RuntimeError('Không đưa được chốt lên trước job đang chờ: ' + result.stderr[:200])
            jobs, _, _, error = queue_data()
            if error:
                raise RuntimeError('Không kiểm tra được thứ tự TSP sau khi đặt chốt: ' + error)
            queued = [job['id'] for job in jobs if job['state'] == 'queued']
    return 'guarding'


def patch_native_page(page):
    """Merge terminal work into the native task table while preserving TSP controls."""
    if not isinstance(page,str):
        return None
    footer = '<details><summary>Dữ liệu gốc Task Spooler</summary><pre id="raw" tabindex="0"></pre></details></div></section>'
    header_bell = '<button id="push-bell" class="refresh" type="button"'
    update = 'if(!editing&&!moving&&revision===orderRevision)render(payload)'
    script = 'async function update(){'
    queue_changes = (
        ("const canBulk=j=>['queued','finished','held'].includes(j.state);",
         "const canBulk=j=>j.source==='process'?(j.state==='running'&&Number.isInteger(j.start_ticks))||(j.state==='finished'&&!!j.history_key):!data?.queue_error&&['queued','finished','held'].includes(j.state);"),
        ("const bulkKey=j=>JSON.stringify([j.id,j.state,j.command,j.code,j.directory,j.label]);",
         "const bulkKey=j=>JSON.stringify([j.id,j.state,j.command,j.code,j.directory,j.label,j.source,j.history_key,j.start_ticks]);"),
        ("all.disabled=moving||editing||!visibleBulk.length||!!data?.queue_error;",
         "all.disabled=moving||editing||!visibleBulk.length;"),
        ("$('bulk-delete').disabled=moving||editing||!selectedJobs.size||!!data?.queue_error;",
         "$('bulk-delete').disabled=moving||editing||!selectedJobs.size;"),
        ("c.disabled=moving||editing||!!data?.queue_error;",
         "c.disabled=moving||editing;"),
        ("if(moving||editing||!data||data.queue_error)return;",
         "if(moving||editing||!data)return;"),
        ("$('bulk-delete-all').disabled=moving||editing||!data?.jobs.some(canBulk)||!!data?.queue_error;",
         "$('bulk-delete-all').disabled=moving||editing||![...(data?.jobs||[]),...terminalSubmitRows].some(canBulk);"),
        ("const tasks=(all?data.jobs.filter(canBulk):[...selectedJobs.values()])",
         "const tasks=(all?[...data.jobs,...terminalSubmitRows].filter(canBulk):[...selectedJobs.values()])"),
        ("if(!tasks.length||!await confirmAction('Xóa '+tasks.length+(all?' tác vụ không chạy trên mọi trang?':' tác vụ đã chọn?')))return;",
         "const live=tasks.filter(j=>j.source==='process'&&j.state==='running').length;"
         "if(!tasks.length||!await confirmAction('Xóa '+tasks.length+(all?' tác vụ trên mọi trang?':' tác vụ đã chọn?')+"
         "(live?' Sẽ dừng '+live+' lệnh ngoài TSP đang chạy và các tiến trình con.':'')+' Tệp tính toán vẫn được giữ.'))return;"),
        ("try{for(const j of tasks){controlMessage('Đang xóa '+(removed+errors.length+1)+' / '+tasks.length+'…');try{\n const r=await fetch('/api/cancel',{method:'POST'",
         "try{for(const j of tasks){controlMessage('Đang xóa '+(removed+errors.length+1)+' / '+tasks.length+'…');try{\n"
         " if(j.source==='process'){const running=j.state==='running';"
         "const r=await fetch(running?'/api/central-process-control':'/api/central-process-history',{method:'POST',headers:{'Content-Type':'application/json'},"
         "body:JSON.stringify(running?{id:j.id,start_ticks:j.start_ticks}:{keys:[j.history_key]})});"
         "const reply=await r.json();if(!r.ok||reply.action!==(running?'stop':'remove')||(!running&&reply.deleted!==1))throw Error(reply.error||'Không xác nhận được thao tác');"
         "selectedJobs.delete(j.id);terminalSubmitRows=terminalSubmitRows.filter(x=>x.id!==j.id);terminalSubmitSignature='';removed++;continue;}"
         "const r=await fetch('/api/cancel',{method:'POST'"),
        ("const matching=data.jobs.map(", "const matching=[...terminalSubmitRows,...data.jobs].map("),
        ("const current=new Map(data.jobs.map(j=>[j.id,j]));",
         "const current=new Map([...terminalSubmitRows,...data.jobs].map(j=>[j.id,j]));"),
        ("if(!data.queue_error){const current=new Map(",
         "{const current=new Map("),
        ("const signature=JSON.stringify([data.jobs,data.queue_error,",
         "const signature=JSON.stringify([data.jobs,terminalSubmitRows,data.queue_error,"),
        ("data.jobs.length+' tác vụ · Tạm giữ: '",
         "(data.jobs.length+terminalSubmitRows.length)+' tác vụ · Tạm giữ: '"),
        ("addBulk(cell(tr,'Mã tác vụ',j.original_id?'#'+j.original_id:'#'+j.id,'id'),j);",
         "const idCell=cell(tr,'Mã tác vụ',j.original_id?'#'+j.original_id:'#'+j.id,'id');"
         "if(j.source==='process')idCell.append(el('small',' · Ngoài TSP','terminal-source'));addBulk(idCell,j);"),
        ("if(['running','queued','finished','held','hold_review'].includes(j.state)){makeCancel(o,j);",
         "if(j.source!=='process'&&['running','queued','finished','held','hold_review'].includes(j.state)){makeCancel(o,j);"),
        ("else o.append(el('span','—','muted'));body.append(tr)",
         "else if(j.source==='process'&&j.state==='finished'&&j.history_key){"
         "makeTerminalCancel(o,j);makeTerminalRerun(o,j)}"
         "else if(j.source==='process'&&j.state==='running'&&Number.isInteger(j.start_ticks)){makeTerminalCancel(o,j)}"
         "else o.append(el('span','Chỉ xem','muted'));body.append(tr)"),
        ("d.jobs.filter(j=>state(j)===s).length);",
         "d.jobs.filter(j=>state(j)===s).length+(s==='running'?terminalSubmitRows.filter(j=>j.state==='running').length:0));"),
    )
    if any(page.count(anchor)!=1 for anchor in (footer,header_bell,update,script,*[old for old,_ in queue_changes])):
        return None
    home = ('<a id="dft-console-home" class="refresh" href="https://ginhust.github.io/dft-central/"'
            ' title="Về Tổng quan DFT Console" aria-label="Về Tổng quan DFT Console">'
            '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"'
            ' stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
            '<path d="M3 10 12 3l9 7v11h-7v-7h-4v7H3z"/></svg></a>')
    page=page.replace(header_bell,home+header_bell,1)
    panel = '<span id="terminal-submits">Ngoài TSP: <b id="terminal-submit-count">0</b></span>'
    page=page.replace(footer,footer.replace('</div></section>',panel+'</div></section>'))
    page=page.replace('title="Xóa tất cả tác vụ không chạy (mọi trang)" aria-label="Xóa tất cả tác vụ không chạy"',
                      'title="Xóa tác vụ có thể chọn trên mọi trang; dừng lệnh ngoài TSP đang chạy" aria-label="Xóa tất cả tác vụ có thể chọn"',1)
    for old,new in queue_changes:
        page=page.replace(old,new,1)
    hold_queue_changes = (
        ("if(j.state==='queued'&&!data.jobs.some(x=>x.hold_key)){tr.dataset.queueId=j.id;makeHandle(o,j,tr,rows);}",
         "if(j.hold_key)tr.dataset.queueId=j.id;if(j.state==='queued'){tr.dataset.queueId=j.id;makeHandle(o,j,tr,rows);}"),
        ("const expected=data.jobs.filter(x=>x.state==='queued').map(x=>x.id);",
         "const expected=data.jobs.filter(x=>x.state==='queued'||x.hold_key).map(x=>x.id);"),
        ("const visible=rows.filter(x=>x.state==='queued').map(x=>x.id);",
         "const visible=rows.filter(x=>x.state==='queued'||x.hold_key).map(x=>x.id);"),
    )
    for old,new in hold_queue_changes:
        if page.count(old)==1:
            page=page.replace(old,new,1)
    extra = r'''const thermalScale=document.querySelectorAll('#temperature-labels text');
thermalScale.forEach((label,index)=>{if(index<5)label.textContent=String(index*25)});
const diskLabel=document.querySelector('.disk-meter .meter-label > span');
if(diskLabel)diskLabel.textContent='Dung lượng';
const diskMeter=document.querySelector('.disk-meter');
const diskUsageDetail=document.createElement('small');
diskUsageDetail.id='disk-usage-detail';
if(diskMeter)diskMeter.append(diskUsageDetail);
renderTemperature=function(sensor){renderGauge('temperature',sensor?.celsius,'°C',100)};
renderDisk=function(disk){
  const total=disk?.total_bytes, free=disk?.free_bytes, available=disk?.available_bytes;
  const used=Number.isFinite(disk?.used_bytes)?disk.used_bytes:
    Number.isFinite(total)&&Number.isFinite(free)?total-free:
    Number.isFinite(total)&&Number.isFinite(available)?total-available:null;
  const valid=Number.isFinite(used)&&Number.isFinite(total)&&total>0&&used>=0&&used<=total;
  renderGauge('disk',valid?100*used/total:null);
  diskUsageDetail.textContent=valid?(used/1073741824).toLocaleString('vi-VN',{maximumFractionDigits:1})+' / '+
    (total/1073741824).toLocaleString('vi-VN',{maximumFractionDigits:1})+' GiB':'—';
  const folder=disk?.directory?'#'+disk.job_id+' · '+disk.directory:'—';
  put('diskfolder',folder);
  $('disk').closest('.resource').title=folder==='—'?'Chưa xác định được thư mục tính toán':folder;
};
let terminalSubmitRows=[],terminalSubmitBusy=false,terminalSubmitSignature='',terminalActionBusy=false;
function makeTerminalCancel(parent,job){
  const running=job.state==='running',button=el('button',undefined,'cancel-job');button.type='button';
  button.innerHTML=running?'<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="1.5"/></svg>':
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M2 4h12M6 4V2h4v2M4 4l1 10h6l1-10M7 6v5M9 6v5"/></svg>';
  button.title=running?'Dừng lệnh ngoài TSP':'Xóa lệnh ngoài TSP khỏi lịch sử';
  button.setAttribute('aria-label',button.title+' #'+job.id);
  button.addEventListener('click',()=>{if(!editing&&!moving&&!terminalActionBusy)(running?stopTerminalJob(job):removeTerminalHistory([job]))});
  parent.append(button);
}
function makeTerminalRerun(parent,job){
  const button=el('button',undefined,'rerun-job');button.type='button';
  button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 1 3 6.7M3 12V5m0 7h7"/></svg>';
  button.title='Chạy lại lệnh ngoài TSP qua hàng đợi TSP';button.setAttribute('aria-label',button.title+' #'+job.id);
  button.disabled=!!data.queue_error;
  button.addEventListener('click',()=>{if(!editing&&!moving&&!terminalActionBusy&&!button.disabled)rerunTerminalJob(job)});
  parent.append(button);
}
const renderTspCurrent=renderCurrent;
function compactCurrentPath(path){
  const full=String(path||'');
  return full.replace(/^\/home\/[^/]+(?:\/|$)/,'')||'.';
}
renderCurrent=function(snapshot){
  renderTspCurrent(snapshot);
  for(const path of $('current-folders').querySelectorAll('.current-path')){
    path.textContent=compactCurrentPath(path.title||path.textContent);
  }
  const running=terminalSubmitRows.filter(job=>job.state==='running');
  if(!running.length)return;
  const target=$('current-folders');
  target.querySelector('.current-empty')?.remove();
  const shown=new Set((snapshot.active_directories||[]).map(item=>String(item.job_id)));
  for(const job of running){
    if(shown.has(String(job.id)))continue;
    const box=el('div',undefined,'current-item terminal-current-item');
    const folder=el('div',job.directory?compactCurrentPath(job.directory):'Chưa xác định được thư mục','current-path terminal-current-path');
    folder.title=job.directory||'';
    box.append(folder);
    target.append(box);
  }
};
async function removeTerminalHistory(rows){
  if(terminalActionBusy||!rows.length||!await confirmAction('Xóa '+rows.length+' bản ghi submit ngoài TSP? Tệp tính toán vẫn được giữ trên máy.'))return;
  terminalActionBusy=true;
  const keys=rows.map(j=>j.history_key);
  try{const r=await fetch('/api/central-process-history',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({keys})});
    const result=await r.json();if(!r.ok||result.action!=='remove'||result.deleted!==keys.length)throw Error(result.error||'Chưa xác nhận xóa lịch sử');
    controlMessage('Đã xóa '+result.deleted+' bản ghi ngoài TSP.');terminalSubmitSignature='';await refreshTerminalSubmits();}
  catch(e){controlMessage(e.message,true)}finally{terminalActionBusy=false}
}
async function stopTerminalJob(job){
  if(terminalActionBusy||!await confirmAction('Dừng lệnh '+job.command+' và các tiến trình con? Phép tính sẽ bị ngắt.'))return;
  terminalActionBusy=true;
  try{const r=await fetch('/api/central-process-control',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:job.id,start_ticks:job.start_ticks})});
    const result=await r.json();if(!r.ok||result.action!=='stop')throw Error(result.error||'Chưa xác nhận dừng tiến trình');
    controlMessage('Đã gửi lệnh dừng '+job.command+'.');terminalSubmitSignature='';await refreshTerminalSubmits();}
  catch(e){controlMessage(e.message,true)}finally{terminalActionBusy=false}
}
async function rerunTerminalJob(job){
  if(terminalActionBusy||!await confirmAction('Chạy lại lệnh #'+job.id+' qua TSP? Kết quả cũ trong cùng thư mục có thể bị ghi đè.'))return;
  terminalActionBusy=true;
  try{const r=await fetch('/api/central-process-rerun',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({history_key:job.history_key})});
    const result=await r.json();if(!r.ok||result.action!=='rerun')throw Error(result.error||'Chưa xác nhận chạy lại');
    controlMessage('Đã đưa lệnh #'+job.id+' vào TSP với mã #'+result.id+'.');$('filter').value='all';pageIndex=0;await update();}
  catch(e){controlMessage('Không chạy lại được: '+e.message,true)}finally{terminalActionBusy=false}
}
async function refreshTerminalSubmits(){
  if(terminalSubmitBusy)return;terminalSubmitBusy=true;
  try{const r=await fetch('/api/central-submits',{cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);
    const payload=await r.json(),rows=Array.isArray(payload.jobs)?payload.jobs.map(j=>({...j,code:j.code??null})):[];
    const signature=JSON.stringify(rows.map(j=>[j.id,j.state,j.command,j.directory,j.history_key]));if(signature===terminalSubmitSignature)return;
    terminalSubmitSignature=signature;terminalSubmitRows=rows;
    put('terminal-submit-count',rows.length);
    if(data&&!data.queue_error)put('running',data.jobs.filter(j=>state(j)==='running').length+rows.filter(j=>j.state==='running').length);
    if(data)renderCurrent(data);
    if(!editing&&!moving)renderJobs();
  }catch(e){$('terminal-submits').title='Chưa đọc được lệnh submit ngoài TSP: '+e.message}
  finally{terminalSubmitBusy=false}
}
'''
    page=page.replace(script,extra+script)
    page=page.replace(update,'if(!editing&&!moving&&revision===orderRevision){render(payload);void refreshTerminalSubmits()}')
    style = ('<style id="terminal-submit-style">'
             '#terminal-submits{display:inline-flex;gap:4px;align-items:center;white-space:nowrap;color:#185b50;font:600 13px Arial,"Segoe UI",sans-serif}'
             '.terminal-source{color:#167365;font:700 11px Arial,"Segoe UI",sans-serif;white-space:nowrap}'
             '.terminal-current-path{font-weight:500;letter-spacing:0;font-size:clamp(16px,1.65vw,24px)}'
             '#disk-usage-detail{display:block;text-align:center;font:500 13px Arial,"Segoe UI",sans-serif;color:#3b5c66;padding:0 5px 5px}'
             '</style>')
    page=page.replace('</head>',style+'</head>',1)
    return page


class MpiProcessHistory:
    """Monitor-owned history shared by every browser, with 14-day retention."""
    def __init__(self,root):
        self.folder=root / '.central-process-history'
        self.database=self.folder / 'runs.sqlite3'
        self.lock=threading.Lock()

    def observe(self,jobs,now=None):
        now=int(time.time() if now is None else now)
        selected=[{**job,**instance,'process_count':1,'instances':[]} for job in jobs
                  if job.get('mpi_related') and job.get('state')=='running'
                  for instance in (job.get('instances') or [job])]
        with self.lock:
            self.folder.mkdir(mode=0o700,exist_ok=True)
            with closing(sqlite3.connect(self.database,timeout=3)) as db, db:
                db.execute('CREATE TABLE IF NOT EXISTS runs (key TEXT PRIMARY KEY, payload TEXT NOT NULL, last_seen INTEGER NOT NULL, finished INTEGER)')
                db.execute('CREATE TABLE IF NOT EXISTS deleted (key TEXT PRIMARY KEY, removed INTEGER NOT NULL)')
                db.execute('DELETE FROM runs WHERE finished IS NOT NULL AND finished<?',(now-14*86400,))
                db.execute('DELETE FROM deleted WHERE removed<?',(now-14*86400,))
                active=[]
                for job in selected:
                    key=str(job['id'])+':'+str(job.get('start_ticks',job.get('started_at',0)))+':'+str(job.get('directory',''))
                    active.append(key)
                    if db.execute('SELECT 1 FROM deleted WHERE key=?',(key,)).fetchone():
                        continue
                    db.execute('INSERT INTO runs VALUES (?,?,?,NULL) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload,last_seen=excluded.last_seen,finished=NULL',
                               (key,json.dumps(job,ensure_ascii=False),now))
                if active:
                    marks=','.join('?' for _ in active)
                    db.execute('UPDATE runs SET finished=? WHERE finished IS NULL AND key NOT IN ('+marks+')',(now,*active))
                else:
                    db.execute('UPDATE runs SET finished=? WHERE finished IS NULL',(now,))
                rows=db.execute('SELECT key,payload,finished FROM runs WHERE finished IS NOT NULL ORDER BY finished DESC LIMIT 500').fetchall()
        return [{**json.loads(payload),'history_key':hashlib.sha256(key.encode()).hexdigest()[:32],
                 'state':'finished','elapsed':None,'code':None,
                 'finished_at':datetime.fromtimestamp(finished,timezone.utc).isoformat(timespec='seconds')}
                for key,payload,finished in rows]

    def clear(self,keys):
        """Remove only exact finished rows and prevent a stale scan from restoring them."""
        if not self.database.is_file():
            return 0
        removed=0
        with self.lock:
            with closing(sqlite3.connect(self.database,timeout=3)) as db, db:
                db.execute('BEGIN IMMEDIATE')
                now=int(time.time())
                wanted=set(keys)
                for (key,) in db.execute('SELECT key FROM runs WHERE finished IS NOT NULL').fetchall():
                    if hashlib.sha256(key.encode()).hexdigest()[:32] in wanted:
                        db.execute('INSERT OR REPLACE INTO deleted VALUES (?,?)',(key,now))
                        removed+=db.execute('DELETE FROM runs WHERE key=? AND finished IS NOT NULL',(key,)).rowcount
        return removed

    def finished(self,key_digest):
        """Read one completed command from local history; callers provide no shell text."""
        if not self.database.is_file():
            return None
        with self.lock:
            with closing(sqlite3.connect(self.database,timeout=3)) as db:
                for key,payload in db.execute('SELECT key,payload FROM runs WHERE finished IS NOT NULL'):
                    if hashlib.sha256(key.encode()).hexdigest()[:32]==key_digest:
                        return json.loads(payload)
        return None

    def suppress_running(self,job):
        """Hide a stopped terminal command and its future completed-history rows."""
        now=int(time.time())
        instances=job.get('instances') or [job]
        with self.lock:
            self.folder.mkdir(mode=0o700,exist_ok=True)
            with closing(sqlite3.connect(self.database,timeout=3)) as db, db:
                db.execute('CREATE TABLE IF NOT EXISTS runs (key TEXT PRIMARY KEY, payload TEXT NOT NULL, last_seen INTEGER NOT NULL, finished INTEGER)')
                db.execute('CREATE TABLE IF NOT EXISTS deleted (key TEXT PRIMARY KEY, removed INTEGER NOT NULL)')
                for instance in instances:
                    key=str(instance['id'])+':'+str(instance['start_ticks'])+':'+str(job['directory'])
                    db.execute('INSERT OR REPLACE INTO deleted VALUES (?,?)',(key,now))
                    db.execute('DELETE FROM runs WHERE key=?',(key,))


def stop_terminal_process(job, excluded_pids=(), proc=pathlib.Path('/proc'), uid=None):
    """Signal only the verified, current user's terminal command and children."""
    if uid is None:
        uid=os.getuid()
    if job.get('source')!='process' or job.get('state')!='running':
        raise ValueError('Tác vụ không còn chạy ngoài TSP.')
    instances=job.get('instances') or [job]
    roots={}
    for item in instances:
        identifier=str(item.get('id',''))
        if not re.fullmatch(r'[PM][0-9]+',identifier) or not isinstance(item.get('start_ticks'),int):
            raise ValueError('Thiếu mã tiến trình chính xác.')
        roots[int(identifier[1:])]=item['start_ticks']
    excluded={int(pid) for pid in excluded_pids if str(pid).isdecimal()}
    if not roots or any(pid in excluded or pid in (0,1,os.getpid()) for pid in roots):
        raise ValueError('Tiến trình thuộc hàng đợi TSP hoặc monitor.')

    def inspect(pid):
        folder=proc/str(pid)
        if folder.stat().st_uid!=uid:
            raise PermissionError('Tiến trình không thuộc người dùng monitor.')
        stat=(folder/'stat').read_text()
        fields=stat[stat.rfind(')')+2:].split()
        if len(fields)<20 or fields[0] in ('Z','X'):
            raise ProcessLookupError(pid)
        return int(fields[1]),int(fields[19])

    for pid,ticks in roots.items():
        if inspect(pid)[1]!=ticks:
            raise ProcessLookupError('Tiến trình đã thay đổi; hãy tải lại danh sách.')
    children={}
    for folder in proc.iterdir():
        if not folder.name.isdecimal():
            continue
        pid=int(folder.name)
        if pid in roots or pid in excluded or pid in (0,1,os.getpid()):
            continue
        try:
            parent,ticks=inspect(pid)
            children[pid]=(parent,ticks)
        except (OSError,ValueError):
            continue
    selected=[]
    for pid,(parent,ticks) in children.items():
        visited={pid}
        while parent in children and parent not in visited:
            visited.add(parent)
            parent=children[parent][0]
        if parent in roots:
            selected.append((pid,ticks))
    if len(selected)>512:
        raise ValueError('Quá nhiều tiến trình con; cần kiểm tra trực tiếp trên máy.')
    sent=0
    for pid,ticks in [*roots.items(),*selected]:
        try:
            if inspect(pid)[1]!=ticks:
                continue
            os.kill(pid,signal.SIGTERM)
            sent+=1
        except ProcessLookupError:
            continue
    if not sent:
        raise ProcessLookupError('Tiến trình đã kết thúc; hãy tải lại danh sách.')
    return sent


def overview_subscription(sub, origin):
    """A public subscriber can supply only a push-service endpoint and its browser keys."""
    if not isinstance(sub, dict):
        raise ValueError()
    endpoint = sub.get('endpoint')
    if not isinstance(endpoint, str) or len(endpoint) > 2048:
        raise ValueError()
    url = urlsplit(endpoint)
    host = url.hostname or ''
    apple = host.endswith('.push.apple.com')
    google = host == 'fcm.googleapis.com' and url.path.startswith(('/fcm/send/', '/wp/'))
    mozilla = host == 'updates.push.services.mozilla.com' and url.path.startswith('/wpush/')
    if not (apple or google or mozilla) or url.scheme != 'https' or url.netloc not in (host, host+':443'):
        raise ValueError()
    if url.query or url.fragment or not re.fullmatch(r'/[A-Za-z0-9/_=.-]+',url.path) or '..' in url.path:
        raise ValueError()
    keys = {}
    for name, length in [('p256dh',65), ('auth',16)]:
        value = sub['keys'][name]
        if not isinstance(value, str) or not re.fullmatch(r'[A-Za-z0-9_-]{20,90}',value):
            raise ValueError()
        decoded = base64.urlsafe_b64decode(value+'='*(-len(value)%4))
        if len(decoded) != length or (name == 'p256dh' and decoded[0] != 4):
            raise ValueError()
        keys[name] = value
    return {'endpoint':endpoint, 'keys':keys, '_dft_console':origin, '_dft_overview':True}


def install(handler, source_file, origin, snapshot, ui_version):
    root = pathlib.Path(source_file).resolve().parent
    lock = threading.Lock()
    process_lock=threading.Lock()
    process_cache={'until':0.0,'jobs':[]}
    history_store=MpiProcessHistory(root)
    observed_mpi_roots=set()
    suppressed_tsp_roots=set()
    classification_lock=threading.Lock()
    def unmanaged_processes(detected,existing):
        running=[job for job in existing if isinstance(job,dict) and job.get('state')=='running']
        free,managed=partition_tsp_processes(detected,existing)
        # When TSP has not yet reported its PID, retain the original exact-command fallback.
        unresolved=[job for job in running if not str(job.get('pid','')).isdecimal()]
        if unresolved:
            still_free=[]
            for job in free:
                script=str(job.get('command') or '').split()[-1]
                if any(str(other.get('directory') or '')==job.get('directory') and
                       script in str(other.get('command') or '') for other in unresolved):
                    managed.append(job)
                else:
                    still_free.append(job)
            free=still_free
        with classification_lock:
            for job in managed:
                if not job.get('mpi_related'):
                    continue
                keys={str(item['id'])+':'+str(item.get('start_ticks')) for item in (job.get('instances') or [job])}
                if keys-suppressed_tsp_roots:
                    try:
                        history_store.suppress_running(job)
                        suppressed_tsp_roots.update(keys)
                    except (OSError,sqlite3.Error) as error:
                        print('TSP child history cleanup unavailable:',error,flush=True)
            visible=terminal_process_jobs(free)
            live={job['id']+':'+str(job.get('start_ticks')) for job in visible}
            observed_mpi_roots.intersection_update(live)
            observed_mpi_roots.update(job['id']+':'+str(job.get('start_ticks')) for job in visible if job.get('mpi_related'))
            for job in visible:
                if job['id']+':'+str(job.get('start_ticks')) in observed_mpi_roots:
                    job['mpi_related']=True
        return visible
    def monitored_sample():
        sample=snapshot()
        if not isinstance(sample,dict):
            return sample
        with process_lock:
            if time.monotonic()>=process_cache['until']:
                process_cache['jobs']=[*python_process_jobs(monitor_file=source_file,
                    exclude_names=PC_BACKGROUND_SCRIPTS if pc_host else ()),*mpi_launcher_jobs()]
                process_cache['until']=time.monotonic()+1
            detected=list(process_cache['jobs'])
        existing=sample.get('jobs')
        if not isinstance(existing,list):
            return sample
        unmanaged=unmanaged_processes(detected,existing)
        try:
            prior=history_store.observe(unmanaged)
        except (OSError,sqlite3.Error) as error:
            print('MPI history unavailable:',error,flush=True)
            prior=[]
        native_rows=[]
        for job in (*unmanaged,*prior):
            safe={key:value for key,value in job.items() if key!='argv'}
            if isinstance(safe.get('instances'),list):
                safe['instances']=[{key:value for key,value in instance.items() if key!='argv'}
                                   for instance in safe['instances']]
            native_rows.append({**safe,'label':'','pid':job['id'][1:] if job['state']=='running' else ''}
                               if native_page is not None else safe)
        mpi=list(sample.get('mpi') or [])
        mpi.extend(mpi_process_rows(detected,unmanaged,mpi))
        active=list(sample.get('active_directories') or [])
        display=monitor.get('display_active_path')
        for job in unmanaged:
            launchers=[proc for proc in mpi if proc.get('job_id')==job['id']]
            locations=list(dict.fromkeys((proc['directory'],proc['pid']) for proc in launchers)) if launchers else \
                [(job['directory'],job['id'][1:])] if job.get('directory') else []
            for full,pid in locations:
                if any(row.get('job_id')==job['id'] and row.get('full_directory')==full for row in active):
                    continue
                active.append({'job_id':job['id'],'directory':display(full) if callable(display) else full,
                               'full_directory':full,'pids':[pid],
                               'source':'mpi' if launchers else 'task'})
        return {**sample,'jobs':[*existing,*native_rows], 'mpi':mpi,
                'active_directories':active}
    old_auth = handler.central_auth
    old_get, old_post = handler.do_GET, handler.do_POST
    old_options, old_summary = handler.do_OPTIONS, handler._central
    old_end_headers = handler.end_headers
    old_send_header = handler.send_header
    old_send = handler.send
    overview_route = '/api/central-overview'
    work_route = overview_route + '?work=1'
    sharing_file = root / '.central-share-work'
    overview_lock = threading.Lock()
    overview_until = 0.0
    overview_result = None
    work_rows = None
    mpi_rows = None
    sharing_active = False
    push_route = '/api/central-push'
    public_push_route = '/api/central-overview-push'
    browser_route = '/api/central-browser'
    devices_route = '/api/central-devices'
    process_history_route = '/api/central-process-history'
    process_control_route = '/api/central-process-control'
    process_rerun_route = '/api/central-process-rerun'
    reboot_route = '/api/central-reboot'
    routes = ('/api/central-session', '/api/central-preferences', push_route, public_push_route,
              browser_route, devices_route, process_history_route, process_control_route, process_rerun_route,
              reboot_route)
    browsers = BrowserAccess(root)
    monitor = vars(sys.modules[handler.__module__])
    machine_id = (urlsplit(monitor.get('PUSH_ORIGIN') or '').hostname or '').split('.')[0]
    pc_host = machine_id.casefold()=='pc' or root.parent.name.casefold()=='pc'
    machine = {'pc':'PC', 'truong':'truong'}.get(machine_id.casefold(),machine_id.upper())
    if (machine_id.casefold() == 'truong' or root.parent.name.casefold() == 'truong') and (root / '.dft-console-auto-update').is_file():
        def automatic_updates():
            last_error = ''
            time.sleep(60)
            while True:
                try:
                    auto_update_once(root, source_file)
                    last_error = ''
                except Exception as error:
                    message = str(error)
                    if message != last_error:
                        print('DFT monitor update failed:', message, flush=True)
                        last_error = message
                time.sleep(AUTO_UPDATE_INTERVAL)
        threading.Thread(target=automatic_updates, name='dft-console-auto-update', daemon=True).start()
    native_calculation_disk = monitor.get('calculation_disk')
    if callable(native_calculation_disk):
        def calculation_disk_with_used(jobs, active):
            return measured_disk_usage(native_calculation_disk(jobs, active))
        monitor['calculation_disk'] = calculation_disk_with_used
    native_page=patch_native_page(monitor.get('PAGE'))
    if native_page is not None:
        native_version=hashlib.sha256(native_page.encode('utf-8')).hexdigest()[:16]
        monitor['PAGE']=native_page.replace(str(ui_version),native_version)
        monitor['UI_VERSION']=native_version
        ui_version=native_version
    native_visible_queue = monitor.get('visible_queue')
    if callable(native_visible_queue):
        def visible_queue_without_manual_gate(jobs):
            rows, warning = native_visible_queue(jobs)
            return [job for job in rows if not str(job.get('label', '')).startswith(MANUAL_GATE_PREFIX)], warning
        monitor['visible_queue'] = visible_queue_without_manual_gate
    native_queued_ids = monitor.get('queued_ids')
    if callable(native_queued_ids) and callable(monitor.get('queue_data')):
        def queued_ids_without_manual_gate():
            return visible_queued_ids(native_queued_ids, monitor['queue_data'])
        monitor['queued_ids'] = queued_ids_without_manual_gate
    native_move = monitor.get('move_job')
    native_swap = monitor.get('swap_jobs')
    if callable(native_move) and callable(native_swap) and callable(monitor.get('gate_records')):
        def move_with_hold(job, position, expected):
            if monitor['gate_records']():
                try:
                    return held_queue_order(monitor, job, expected, position=position)
                finally:
                    monitor['CACHE'].clear()
            return native_move(job, position, expected)
        def swap_with_hold(job, other, expected):
            if monitor['gate_records']():
                try:
                    return held_queue_order(monitor, job, expected, other=other)
                finally:
                    monitor['CACHE'].clear()
            return native_swap(job, other, expected)
        monitor['move_job'] = move_with_hold
        monitor['swap_jobs'] = swap_with_hold
    if pathlib.Path('/proc/uptime').exists():
        def history_watch():
            last_manual_seen = -1e9
            last_guard_error = ''
            while True:
                try:
                    with process_lock:
                        detected=[*python_process_jobs(monitor_file=source_file,
                            exclude_names=PC_BACKGROUND_SCRIPTS if pc_host else ()),*mpi_launcher_jobs()]
                        process_cache.update(until=time.monotonic()+1,jobs=detected)
                    with monitor['LOCK']:
                        existing, _, _, queue_error = monitor['queue_data']()
                        if queue_error:
                            raise RuntimeError(queue_error)
                        unmanaged=unmanaged_processes(detected,existing)
                        if unmanaged:
                            last_manual_seen = time.monotonic()
                        busy = bool(unmanaged) or time.monotonic() - last_manual_seen < 2
                        manual_gate_step(monitor['queue_data'], monitor['command'], root, busy)
                    last_guard_error = ''
                    history_store.observe(unmanaged)
                except Exception as error:
                    message = str(error)
                    if message != last_guard_error:
                        print('TSP manual guard:', error, flush=True)
                        last_guard_error = message
                time.sleep(0.5)
        threading.Thread(target=history_watch,name='dft-mpi-history',daemon=True).start()
    deliver = monitor.get('delivery_payload')
    native_payload = monitor.get('make_push_payload')
    deliver_batch = monitor.get('push_delivery_once')
    if callable(deliver):
        def delivery_payload(event, count, token, subscription):
            if subscription.get('_dft_console') == origin:
                return console_notice(event, subscription.get('_dft_overview') is True, machine)
            return deliver(event, count, token, subscription)
        monitor['delivery_payload'] = delivery_payload
    elif callable(native_payload):
        def make_push_payload(event, count, token):
            with monitor['PUSH_LOCK']:
                device = monitor['PUSH_STATE']['devices'].get(token, {})
                subscription = device.get('subscription', {})
            if subscription.get('_dft_console') == origin:
                payload = native_payload(event, count, token)
                notice = console_notice(event, subscription.get('_dft_overview') is True, machine)
                payload.update(notice)
                payload['notification'] = {
                    **payload.get('notification', {}),
                    'title':notice['title'],
                    'body':notice['body'],
                    'navigate':origin + '/dft-central/?muc=notifications',
                }
                return payload
            return native_payload(event, count, token)
        monitor['make_push_payload'] = make_push_payload

    if callable(deliver_batch):
        last_push_state = None
        def deliver_authorized(retry):
            nonlocal last_push_state
            with monitor['PUSH_LOCK']:
                devices = monitor['PUSH_STATE']['devices']
                linked = {token:d['subscription'].get('_dft_browser') for token,d in devices.items()
                          if d.get('subscription',{}).get('_dft_console') == origin}
            if linked:
                try:
                    def modified(path):
                        return path.stat().st_mtime_ns if path.is_file() else None
                    stamp = (linked, modified(browsers.database), modified(root / '.central-users.json'),
                             modified(root / '.central-admin.json'), int(time.monotonic()//30))
                    if stamp != last_push_state:
                        users = allowed_users(root)
                        active = set()
                        if browsers.database.is_file():
                            with browsers.connect() as db:
                                active = {digest for digest,user in db.execute('SELECT digest,login FROM devices WHERE login IS NOT NULL AND approved=1')
                                          if user == LOCAL_OPERATOR or user in users or user == admin_email(root)}
                        with monitor['PUSH_LOCK']:
                            deleted = False
                            for token,digest in linked.items():
                                if (digest not in active or (admin_locked(root) and not digest)) and devices.get(token,{}).get('subscription',{}).get('_dft_browser') == digest:
                                    del devices[token]
                                    deleted = True
                            if deleted:
                                monitor['push_save']()
                        last_push_state = stamp
                except (OSError, sqlite3.Error):
                    return
            return deliver_batch(retry)
        monitor['push_delivery_once'] = deliver_authorized

    def browser_row(self):
        if self.headers.get('Origin') != origin:
            return None
        return browsers.lookup(browsers.digest(origin, self.headers.get('Authorization', '')))

    def identity(self):
        if self.headers.get('Origin') != origin:
            return None
        try:
            row = browser_row(self)
            if row and row[0]:
                return row[0]
            if admin_locked(root):
                return None
            # Never trust identity headers from clients reaching a LAN listener.
            if not ipaddress.ip_address(self.server.server_address[0]).is_loopback:
                return None
            if not ipaddress.ip_address(self.client_address[0]).is_loopback:
                return None
            login = self.headers.get('Tailscale-User-Login', '').strip().casefold()
            if not login or len(login) > 256 or login not in allowed_users(root) or (admin_email(root) and login != admin_email(root)):
                return None
            return login
        except (OSError, ValueError, TypeError, sqlite3.Error):
            return None

    def auth(self):
        return bool(identity(self)) if admin_locked(root) else bool(identity(self)) or old_auth(self)

    def admin(self):
        digest = browsers.digest(origin, self.headers.get('Authorization',''))
        return bool(admin_email(root) and digest and browsers.is_admin(digest) and
                    browsers.lookup(digest)[0] == admin_email(root))

    def reply(self, code, data):
        self.central_verified = self.headers.get('Origin') == origin
        return self.send(code, json.dumps(data, ensure_ascii=False), 'application/json')

    def preferences(self, write=False):
        login = identity(self)
        if not login:
            return reply(self, 401, {'error': 'Tailscale identity required'})
        if self.path == '/api/central-session':
            row = browser_row(self)
            return reply(self, 200, {'mode': 'browser' if row and row[0] else 'tailscale', 'preferences': True})
        digest = hashlib.sha256((origin + '\n' + login).encode()).hexdigest()
        folder = root / '.central-preferences'
        filename = folder / (digest + '.json')
        browser_digest = browsers.digest(origin, self.headers.get('Authorization',''))
        group_admin = admin(self)
        shared_file = folder / ('.admin-notifications.json' if group_admin else
                                'notice-' + (browser_digest or digest) + '.json')
        try:
            with lock:
                current = {'revision': 0, 'preferences': {}}
                if filename.exists():
                    current = json.loads(filename.read_text())
                shared = {'revision': 0, 'preferences': {}}
                if shared_file.exists():
                    shared = json.loads(shared_file.read_text())
                elif group_admin and (folder / '.notifications.json').exists():
                    # Preserve the previous setting once; only admins may use this group from now on.
                    shared = json.loads((folder / '.notifications.json').read_text())
                if write:
                    length = int(self.headers.get('Content-Length', '0'))
                    if self.headers.get_content_type() != 'application/json' or not 0 < length <= 2048:
                        return reply(self, 400, {'error': 'Invalid preferences request'})
                    body = json.loads(self.rfile.read(length))
                    patch = body.get('patch') if isinstance(body, dict) else None
                    if not isinstance(patch, dict) or not 1 <= len(patch) <= 16:
                        return reply(self, 400, {'error': 'Invalid preferences patch'})
                    for key, value in patch.items():
                        valid = (key in ('artOff', 'railCollapsed') and type(value) is bool) or (
                            isinstance(key, str) and re.fullmatch(r'notice:[a-z0-9_-]{1,32}', key) and type(value) is bool) or (
                            key == 'interval' and type(value) is int and value in (0, 5, 10, 30))
                        if not valid:
                            return reply(self, 400, {'error': 'Unsupported preference'})
                    personal_patch = {key:value for key,value in patch.items() if not key.startswith('notice:')}
                    shared_patch = {key:value for key,value in patch.items() if key.startswith('notice:')}
                    folder.mkdir(mode=0o700, exist_ok=True)
                    for target, record, changes in ((filename,current,personal_patch),(shared_file,shared,shared_patch)):
                        if not changes:
                            continue
                        record['preferences'].update(changes)
                        record['revision'] += 1
                        fd, temp = tempfile.mkstemp(dir=folder, prefix='.pending-')
                        try:
                            with os.fdopen(fd, 'w') as output:
                                json.dump(record, output)
                                output.flush()
                                os.fsync(output.fileno())
                            os.replace(temp, target)
                        finally:
                            if os.path.exists(temp):
                                os.unlink(temp)
                return reply(self, 200, {'revision':current['revision']+shared['revision'],
                                         'preferences':{**current['preferences'],**shared['preferences']}})
        except (ValueError, TypeError, KeyError):
            return reply(self, 400, {'error': 'Invalid preferences'})
        except OSError:
            return reply(self, 503, {'error': 'Preferences storage unavailable'})

    def save_overview_subscription(subscription):
        # Share the native queue and lock, and reserve capacity for existing private clients.
        with monitor['PUSH_LOCK']:
            devices = monitor['PUSH_STATE']['devices']
            for device in devices.values():
                old = device['subscription']
                if old['endpoint'] != subscription['endpoint']:
                    continue
                if old.get('_dft_console') != origin or old.get('keys') != subscription['keys']:
                    return 409, {'error':'Endpoint already registered'}
                if old == subscription:
                    return 200, {'registered':True}
                # The same device now requests public alerts only.
                device['subscription'] = subscription
                try:
                    monitor['push_save']()
                except OSError:
                    device['subscription'] = old
                    raise
                return 200, {'registered':True}
            if len(devices) >= 20 or sum(d['subscription'].get('_dft_overview') is True for d in devices.values()) >= 8:
                return 409, {'error':'Public notification slots are full'}
            token = secrets.token_urlsafe(32)
            devices[token] = {'subscription':subscription,'serial':0,'outbox':[]}
            try:
                monitor['push_save']()
            except OSError:
                del devices[token]
                raise
            return 200, {'registered':True}

    def console_push(self, write=False):
        public = self.path == public_push_route
        if self.headers.get('Origin') != origin or ((not public or admin_locked(root)) and not auth(self)):
            return reply(self, 401, {'error': 'Monitor access required'})
        if public and (not callable(deliver_batch) or not callable(monitor.get('push_save')) or
                       not isinstance(monitor.get('PUSH_STATE',{}).get('devices'),dict) or 'PUSH_LOCK' not in monitor):
            return reply(self, 503, {'error': 'Monitor Web Push is unavailable'})
        key = monitor.get('PUSH_PUBLIC')
        action = monitor.get('push_action')
        if not key or not callable(action) or not (callable(deliver) or callable(native_payload)):
            return reply(self, 503, {'error': 'Monitor Web Push is unavailable'})
        if not write:
            return reply(self, 200, {'publicKey': key})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if self.headers.get_content_type() != 'application/json' or not 0 < length <= 8192:
                raise ValueError()
            data = json.loads(self.rfile.read(length))
            sub = data['subscription']
            if public:
                subscription = overview_subscription(sub, origin)
                if admin_locked(root):
                    subscription['_dft_browser'] = browsers.digest(origin, self.headers.get('Authorization',''))
                result = save_overview_subscription(subscription)
                return reply(self, *result)
            subscription = {'endpoint': sub['endpoint'], 'keys': sub['keys'], '_dft_console': origin}
            row = browser_row(self)
            if row and row[0]:
                subscription['_dft_browser'] = browsers.digest(origin, self.headers.get('Authorization',''))
            status, result = action('/api/push/subscribe', {'subscription': subscription})
        except (ValueError, TypeError, KeyError):
            return reply(self, 400, {'error': 'Invalid subscription'})
        except OSError:
            return reply(self, 503, {'error': 'Unable to save subscription'})
        return reply(self, status, {'registered': True} if status == 200 else {'error': result.get('error')})

    def overview(self):
        nonlocal overview_result, overview_until, work_rows, mpi_rows, sharing_active
        if self.headers.get('Origin') not in (None, origin):
            return reply(self, 403, {'error': 'Origin denied'})
        if admin_locked(root) and not auth(self):
            return reply(self, 401, {'error':'Thiết bị chưa được admin duyệt.'})
        with overview_lock:
            shared = sharing_file.is_file()
            if time.monotonic() >= overview_until or shared != sharing_active:
                sharing_active = shared
                work_rows = None
                mpi_rows = None
                try:
                    sample = monitored_sample()
                    overview_result = (200, {**public_overview(sample), 'shared_work':shared, 'management_links':True})
                    if shared:
                        work_rows = shared_job_rows(sample)
                        mpi_rows = shared_mpi_rows(sample)
                except Exception:
                    overview_result = (503, {'error': 'Monitor unavailable'})
                overview_until = time.monotonic() + 1
            status, data = overview_result
            if self.path == work_route and shared and status == 200:
                data = {**data, 'work':work_rows, 'mpi':mpi_rows}
        return reply(self, status, data)

    def get(self):
        if self.path == '/api/central-submits':
            try:
                jobs=monitored_sample().get('jobs',[])
                return reply(self, 200, {'jobs':[job for job in jobs if job.get('source')=='process']})
            except Exception:
                return reply(self, 503, {'error':'Chưa đọc được lệnh submit.'})
        if self.path == '/api/central-gate':
            return reply(self, 200, {'locked':admin_locked(root)})
        if self.path == devices_route:
            if not admin(self):
                return reply(self, 403, {'error':'Chỉ admin được quản lý thiết bị.'})
            return reply(self, 200, {'devices':browsers.devices()})
        if self.path in (overview_route, work_route):
            return overview(self)
        if self.path == '/api/central-detail':
            if self.headers.get('Origin') != origin:
                return reply(self, 403, {'error':'Origin denied'})
            if not auth(self):
                return reply(self, 401, {'error':'Monitor access required'})
            try:
                return reply(self, 200, {**monitored_sample(),'ui_version':ui_version})
            except Exception:
                return reply(self, 503, {'error':'Monitor unavailable'})
        if self.path == browser_route:
            try:
                row = browser_row(self)
                if row:
                    digest = browsers.digest(origin, self.headers.get('Authorization',''))
                    return reply(self, 200, {'approved': bool(row[0]),'admin':browsers.is_admin(digest)})
                if browsers.pending(browsers.digest(origin, self.headers.get('Authorization',''))):
                    return reply(self, 202, {'approved':False,'pending':True})
                return reply(self, 401, {'error':'Phiên duyệt đã hết hạn hoặc bị thu hồi.'})
            except (OSError, sqlite3.Error):
                return reply(self, 503, {'error':'Chưa đọc được trạng thái thiết bị.'})
        if self.path in (push_route, public_push_route):
            return console_push(self)
        if self.path in routes:
            return preferences(self)
        return old_get(self)

    def post(self):
        if self.path in (overview_route, work_route):
            return reply(self, 405, {'error': 'Read only'})
        if self.path == reboot_route:
            if self.headers.get('Origin') != origin or not auth(self):
                return reply(self, 403, {'error': 'Thiết bị chưa được cấp quyền khởi động lại máy.'})
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if self.headers.get_content_type() != 'application/json' or not 0 < length <= 128:
                    raise ValueError('Yêu cầu khởi động lại không hợp lệ.')
                body = json.loads(self.rfile.read(length))
                if body != {'action': 'enqueue'}:
                    raise ValueError('Chỉ cho phép nạp lệnh khởi động lại cố định.')
                sudo = shutil.which('sudo')
                systemctl = shutil.which('systemctl')
                if not sudo or not systemctl:
                    return reply(self, 503, {'error': 'Máy chưa có đủ lệnh sudo hoặc systemctl.'})
                permission = subprocess.run([sudo, '-n', '-l', systemctl, 'reboot'],
                    stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=5)
                if permission.returncode:
                    return reply(self, 412, {'error': 'Chưa cấp quyền sudo không mật khẩu cho lệnh systemctl reboot trên máy này.'})
                with monitor['LOCK']:
                    job_id = enqueue_reboot(monitor['queue_data'], monitor['command'], sudo, systemctl)
                    cache = monitor.get('CACHE')
                    if hasattr(cache, 'clear'):
                        cache.clear()
                return reply(self, 200, {'action': 'enqueue', 'id': job_id, 'delay_seconds': REBOOT_GRACE_SECONDS})
            except (ValueError, TypeError) as error:
                return reply(self, 409, {'error': str(error)})
            except subprocess.TimeoutExpired:
                return reply(self, 503, {'error': 'Không kiểm tra được quyền khởi động lại. Hãy thử lại.'})
            except (OSError, RuntimeError) as error:
                return reply(self, 503, {'error': str(error) or 'Chưa nạp được lệnh khởi động lại.'})
        if self.path == process_rerun_route:
            caller=self.headers.get('Origin','')
            parsed=urlsplit(caller)
            same_origin=(parsed.scheme in ('http','https') and parsed.netloc.casefold()==self.headers.get('Host','').casefold()
                         and not parsed.path and not parsed.query and not parsed.fragment)
            if not ((caller==origin and auth(self)) or same_origin):
                return reply(self, 403, {'error':'Chưa được cấp quyền chạy lại tác vụ.'})
            try:
                length=int(self.headers.get('Content-Length','0'))
                if self.headers.get_content_type()!='application/json' or not 0<length<=512:
                    raise ValueError('Yêu cầu không hợp lệ.')
                body=json.loads(self.rfile.read(length))
                key=body.get('history_key') if isinstance(body,dict) else None
                if not isinstance(key,str) or not re.fullmatch(r'[0-9a-f]{32}',key):
                    raise ValueError('Mã lịch sử không hợp lệ.')
                recorded=history_store.finished(key)
                if not recorded:
                    return reply(self, 409, {'error':'Tác vụ không còn trong lịch sử. Hãy làm mới.'})
                folder=recorded.get('directory')
                if not isinstance(folder,str) or not os.path.isabs(folder) or not os.path.isdir(folder):
                    raise ValueError('Không tìm thấy thư mục tính toán gốc.')
                argv=recorded.get('argv')
                if not isinstance(argv,list) or not argv:
                    replay_argv=monitor.get('replay_argv')
                    if not callable(replay_argv):
                        return reply(self, 503, {'error':'Monitor chưa hỗ trợ khôi phục lệnh cũ.'})
                    argv=replay_argv({'command':recorded.get('command','')},'')
                if (len(argv)>128 or not all(isinstance(arg,str) and 0<len(arg)<=4096 for arg in argv)
                        or sum(len(arg) for arg in argv)>32768):
                    raise ValueError('Tham số lệnh không hợp lệ.')
                replay_env=monitor.get('replay_environment')
                tracked_env=monitor.get('tracked_env')
                executable=monitor.get('executable_in_folder')
                if not all(callable(fn) for fn in (replay_env,tracked_env,executable)):
                    return reply(self, 503, {'error':'Monitor chưa hỗ trợ chạy lại an toàn.'})
                environment=replay_env('',folder)
                if not executable(argv[0],environment,folder):
                    raise ValueError('Không tìm thấy chương trình '+argv[0]+' trong môi trường chạy lại.')
                tsp=shutil.which('tsp')
                if not tsp:
                    return reply(self, 503, {'error':'Không tìm thấy Task Spooler trên máy.'})
                with monitor['LOCK']:
                    jobs,_,slots,queue_error=monitor['queue_data']()
                    if queue_error:
                        raise ValueError('Không đọc được hàng đợi TSP: '+queue_error)
                    active=[job for job in jobs if job.get('state') in ('running','queued') and
                            job.get('directory') and os.path.realpath(job['directory'])==os.path.realpath(folder)]
                    if any(job.get('command')==recorded.get('command') for job in active):
                        raise ValueError('Lệnh này đã có trong hàng đợi tại cùng thư mục.')
                    if active and not re.fullmatch(r'\d+/1',slots or ''):
                        raise ValueError('Thư mục đang có job khác và hàng đợi có thể chạy song song.')
                    result=subprocess.run([tsp,'-B','-L',folder,'--',*argv],cwd=folder,
                                          env=tracked_env(argv,environment),stdin=subprocess.DEVNULL,
                                          capture_output=True,text=True,timeout=8)
                    new_id=result.stdout.strip()
                    if result.returncode or not re.fullmatch(r'[0-9]+',new_id):
                        raise ValueError('TSP từ chối nạp lệnh: '+(result.stderr.strip() or result.stdout.strip() or 'không trả về ID')[:300])
                    cache=monitor.get('CACHE')
                    if hasattr(cache,'clear'):
                        cache.clear()
                return reply(self, 200, {'action':'rerun','id':new_id,'source':'process'})
            except (ValueError,TypeError) as error:
                return reply(self, 400, {'error':str(error) or 'Không chạy lại được tác vụ.'})
            except subprocess.TimeoutExpired:
                return reply(self, 503, {'error':'Task Spooler phản hồi quá chậm; hãy kiểm tra hàng đợi.'})
            except (OSError,sqlite3.Error):
                return reply(self, 503, {'error':'Chưa nạp lại được tác vụ vào TSP.'})
        if self.path == process_control_route:
            caller=self.headers.get('Origin','')
            parsed=urlsplit(caller)
            same_origin=(parsed.scheme in ('http','https') and parsed.netloc.casefold()==self.headers.get('Host','').casefold()
                         and not parsed.path and not parsed.query and not parsed.fragment)
            if not ((caller==origin and auth(self)) or same_origin):
                return reply(self, 403, {'error':'Chưa được cấp quyền dừng tác vụ.'})
            try:
                length=int(self.headers.get('Content-Length','0'))
                if self.headers.get_content_type()!='application/json' or not 0<length<=512:
                    raise ValueError()
                body=json.loads(self.rfile.read(length))
                identifier=body.get('id') if isinstance(body,dict) else None
                ticks=body.get('start_ticks') if isinstance(body,dict) else None
                if not isinstance(identifier,str) or not re.fullmatch(r'[PM][0-9]+',identifier) or type(ticks) is not int:
                    raise ValueError()
                sample=monitored_sample()
                jobs=sample.get('jobs') or []
                job=next((item for item in jobs if item.get('id')==identifier and
                          item.get('source')=='process' and item.get('state')=='running' and
                          item.get('start_ticks')==ticks),None)
                if job is None:
                    return reply(self, 409, {'error':'Tác vụ đã thay đổi; hãy tải lại danh sách.'})
                with monitor['LOCK']:
                    current_tsp,_,_,queue_error=monitor['queue_data']()
                if queue_error:
                    return reply(self, 503, {'error':'Chưa đối chiếu được hàng đợi TSP; không dừng tiến trình.'})
                free,owned=partition_tsp_processes([job],current_tsp)
                if owned or len(free)!=1:
                    return reply(self, 409, {'error':'Tiến trình hiện thuộc job TSP; hãy dùng nút điều khiển TSP.'})
                count=stop_terminal_process(job,(item.get('pid') for item in current_tsp))
                history_store.suppress_running(job)
                with process_lock:
                    process_cache['until']=0
                return reply(self, 200, {'action':'stop','signalled':count})
            except (ValueError,TypeError):
                return reply(self, 400, {'error':'Tác vụ không hợp lệ.'})
            except ProcessLookupError:
                return reply(self, 409, {'error':'Tiến trình đã kết thúc; hãy tải lại danh sách.'})
            except PermissionError:
                return reply(self, 403, {'error':'Không có quyền dừng tiến trình.'})
            except (OSError,sqlite3.Error):
                return reply(self, 503, {'error':'Chưa dừng được tiến trình trên máy.'})
        if self.path == process_history_route:
            caller=self.headers.get('Origin','')
            parsed=urlsplit(caller)
            same_origin=(parsed.scheme in ('http','https') and parsed.netloc.casefold()==self.headers.get('Host','').casefold()
                         and not parsed.path and not parsed.query and not parsed.fragment)
            if not ((caller==origin and auth(self)) or same_origin):
                return reply(self, 403, {'error':'Chưa được cấp quyền xóa lịch sử.'})
            try:
                length=int(self.headers.get('Content-Length','0'))
                if self.headers.get_content_type()!='application/json' or not 0<length<=65536:
                    raise ValueError()
                body=json.loads(self.rfile.read(length))
                keys=body.get('keys') if isinstance(body,dict) else None
                if not isinstance(keys,list) or not 1<=len(keys)<=500 or not all(
                        isinstance(key,str) and re.fullmatch(r'[0-9a-f]{32}',key) for key in keys):
                    raise ValueError()
                deleted=history_store.clear(keys)
                return reply(self, 200, {'action':'remove','deleted':deleted})
            except (ValueError,TypeError):
                return reply(self, 400, {'error':'Danh sách bản ghi không hợp lệ.'})
            except (OSError,sqlite3.Error):
                return reply(self, 503, {'error':'Chưa xóa được lịch sử trên monitor.'})
        if self.path == browser_route:
            if self.headers.get('Origin') != origin:
                return reply(self, 403, {'error':'Origin denied'})
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if self.headers.get_content_type() != 'application/json' or not 0 < length <= 512:
                    return reply(self, 400, {'error':'Yêu cầu liên kết không hợp lệ.'})
                body = json.loads(self.rfile.read(length))
                if isinstance(body,dict) and body.get('action') == 'invite':
                    login = identity(self)
                    parent = None
                    if admin_locked(root):
                        if not admin(self):
                            return reply(self, 403, {'error':'Chỉ admin được cấp quyền thiết bị.'})
                        login = admin_email(root)
                        parent = browsers.digest(origin, self.headers.get('Authorization',''))
                    elif old_auth(self):
                        users = allowed_users(root)
                        login = next(iter(users)) if len(users) == 1 else LOCAL_OPERATOR
                    elif login:
                        row = browser_row(self)
                        if row and row[0]:
                            parent = browsers.digest(origin,self.headers.get('Authorization',''))
                    if not login:
                        return reply(self, 401, {'error':'Chỉ phiên quản lý được cấp liên kết.'})
                    try:
                        ticket = browsers.invite(origin, login, parent, body.get('batch',''),body.get('code'))
                    except PermissionError:
                        return reply(self, 403, {'error':'Hãy tạo liên kết từ thiết bị quản lý ban đầu.'})
                    return reply(self, 200, {'ticket':ticket,'expires_in':120 if body.get('code') is not None else 600})
                if not isinstance(body,dict) or body.get('action')!='link':
                    return reply(self, 400, {'error':'Hãy dùng liên kết kết nối từ chủ máy.'})
                return reply(self, *browsers.redeem(origin,body.get('ticket'),self.headers.get('Authorization',''),body.get('name',''),body.get('batch','')))
            except (TypeError, ValueError):
                return reply(self, 400, {'error':'Yêu cầu duyệt không hợp lệ.'})
            except (OSError, sqlite3.Error):
                return reply(self, 503, {'error':'Chưa lưu được yêu cầu duyệt.'})
        if self.path == devices_route:
            if not admin(self):
                return reply(self, 403, {'error':'Chỉ admin được quản lý thiết bị.'})
            try:
                length = int(self.headers.get('Content-Length','0'))
                if not 0 < length <= 256:
                    raise ValueError()
                body = json.loads(self.rfile.read(length))
                if not isinstance(body,dict):
                    raise ValueError()
                if body.get('action') == 'purge':
                    return reply(self, 200, {'deleted':browsers.purge_pending()})
                code, action = body['code'], body['action']
                if not isinstance(code,str) or not re.fullmatch(r'[A-HJ-NP-Z2-9]{8}',code):
                    raise ValueError()
                row = next((item for item in browsers.devices() if item['code']==code),None)
                if not row or row['primary'] or action not in ('approve','revoke','promote','demote'):
                    return reply(self, 403, {'error':'Thiết bị không thể thay đổi.'})
                changed = (browsers.approve_device(code) if action=='approve' else
                           browsers.set_admin(code,True) if action=='promote' and not row['admin'] else
                           browsers.set_admin(code,False) if action=='demote' and row['admin'] else
                           browsers.revoke(code) if action=='revoke' else False)
                return reply(self, 200 if changed else 409, {'updated':changed})
            except (ValueError, TypeError, KeyError):
                return reply(self, 400, {'error':'Yêu cầu thiết bị không hợp lệ.'})
        if self.path in (push_route, public_push_route):
            return console_push(self, True)
        if self.path == '/api/central-preferences':
            return preferences(self, True)
        return old_post(self)

    def options(self):
        if self.path in routes or self.path in (overview_route, work_route):
            if self.headers.get('Origin') != origin:
                return reply(self, 403, {'error': 'Origin denied'})
            self.central_verified = True
            self.send_response(204)
            self.send_header('Access-Control-Allow-Methods', 'GET, OPTIONS' if self.path in (overview_route, work_route) else 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')
            self.end_headers()
            return
        return old_options(self)

    def summary(self, preflight=False):
        if admin_locked(root) and not preflight and not identity(self):
            return reply(self, 401, {'error':'Thiết bị chưa được admin duyệt.'})
        if preflight or not identity(self):
            return old_summary(self, preflight)
        try:
            data = monitored_sample()
            jobs = data.get('jobs', [])
            result = {key: data.get(key) for key in (
                'cpu', 'threads', 'cores', 'physical_cores', 'ram', 'cpu_temperature',
                'disk', 'slots', 'updated', 'queue_error')}
            result['counts'] = {key: sum(job.get('state') == key for job in jobs) for key in (
                'running', 'queued', 'held', 'hold_review', 'finished')}
            result['folders'] = overview_folders(jobs) if not data.get('queue_error') else {}
            result['ui_version'] = ui_version
            return reply(self, 200, result)
        except Exception:
            return reply(self, 503, {'error': 'Monitor unavailable'})

    def end_headers(self):
        if self.path.split('?', 1)[0] in ('/', '/index.html') and not getattr(self, '_central_frame_policy', False):
            old_send_header(self, 'Content-Security-Policy', "frame-ancestors 'self' " + origin)
        if self.path.split('?', 1)[0].startswith('/api/central-'):
            self.send_header('Cache-Control', 'no-store')
        return old_end_headers(self)

    def send_header(self, name, value):
        # Only the original UI document may be embedded, and only by this console.
        # API routes retain their original anti-framing headers and validation.
        if self.path.split('?', 1)[0] in ('/', '/index.html'):
            if name.casefold() == 'x-frame-options':
                return
            if name.casefold() == 'content-security-policy':
                self._central_frame_policy = True
                ancestors = "frame-ancestors 'self' " + origin
                if re.search(r'frame-ancestors\s+', value, flags=re.I):
                    value = re.sub(r'frame-ancestors\s+[^;]*', ancestors, value, flags=re.I)
                else:
                    value = value.rstrip('; ') + '; ' + ancestors
        return old_send_header(self, name, value)

    def send(self, status, data, *args, **kwargs):
        # Keep the original application's scripts and actions; normalize text
        # fonts before its existing send() computes Content-Length.
        if self.path.split('?', 1)[0] in ('/', '/index.html') and isinstance(data, str) and re.search(r'<(?:!doctype\s+html|html)[\s>]', data, re.I):
            font = ('<style id="dft-console-font">'
                    'html,html body,html body *{font-family:Arial,sans-serif!important}'
                    '.tag.running{color:#ae2537!important;background:#ffe7eb!important}'
                    '.tag.queued,.tag.held,.tag.hold_review{color:#825400!important;background:#fff0c4!important}'
                    '.tag.finished{color:#16753c!important;background:#def6e6!important}'
                    '.tag.failed{color:#7337a0!important;background:#f1e5fa!important}'
                    '.tag.running::before{background:#cf3042!important}'
                    '.tag.queued::before,.tag.held::before,.tag.hold_review::before{background:#e5a300!important}'
                    '.tag.finished::before{background:#1c9a50!important}'
                    '.tag.failed::before{background:#8a44b6!important}'
                    '</style>')
            if 'id="dft-console-font"' not in data:
                if re.search(r'</head\s*>', data, re.I):
                    data = re.sub(r'</head\s*>', lambda match: font + match.group(), data, count=1, flags=re.I)
                else:
                    data = font + data
        return old_send(self, status, data, *args, **kwargs)

    handler.central_auth = auth
    handler.do_GET, handler.do_POST = get, post
    handler.do_OPTIONS, handler._central = options, summary
    handler.end_headers = end_headers
    handler.send_header = send_header
    handler.send = send


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description='Quản lý kết nối HTTPS của DFT Console.')
    parser.add_argument('action', choices=['link','approve','revoke','list'])
    parser.add_argument('code', nargs='?')
    parser.add_argument('--host', default='truong', help='ID máy trong hosts.js')
    parser.add_argument('--console-url', default='https://ginhust.github.io/dft-central/')
    args = parser.parse_args()
    access = BrowserAccess(pathlib.Path(__file__).resolve().parent)
    if args.action == 'link':
        url = urlsplit(args.console_url)
        if url.scheme!='https' or not url.hostname or url.username or url.password or url.query or url.fragment or not re.fullmatch(r'[a-z0-9_-]+',args.host):
            parser.error('Kiểm tra URL HTTPS của Console và ID máy chủ.')
        users = sorted(allowed_users(access.root))
        login = LOCAL_OPERATOR if not users else users[0] if len(users)==1 else input('Email đã cấu hình trên monitor: ').strip().casefold()
        if login != LOCAL_OPERATOR and login not in users:
            parser.error('Tài khoản chưa được phép.')
        ticket = access.invite(url.scheme+'://'+url.netloc,login)
        print('Mở liên kết riêng dưới đây trên thiết bị của bạn trong vòng 10 phút:')
        print(args.console_url+'#connect='+args.host+'.'+ticket)
    elif args.action == 'list':
        with access.connect() as db:
            for code, login in db.execute('SELECT code,login FROM devices WHERE login IS NOT NULL'):
                print(code[:4]+'-'+code[4:], login)
    else:
        code = (args.code or input('Mã hiển thị trên thiết bị của bạn: ')).strip().replace('-','').upper()
        if not re.fullmatch('[A-HJ-NP-Z2-9]{8}',code):
            parser.error('Mã cần có 8 ký tự.')
        if args.action == 'revoke':
            if not access.revoke(code):
                parser.error('Không tìm thấy thiết bị.')
            print('Đã thu hồi quyền của trình duyệt này.')
        else:
            users = sorted(allowed_users(access.root))
            login = users[0] if len(users) == 1 else input('Email đã cấu hình cho monitor: ').strip().casefold()
            if not access.approve(code,login):
                parser.error('Mã chưa được yêu cầu, đã hết hạn, đã dùng hoặc tài khoản chưa được phép.')
            print('Đã duyệt trình duyệt để xem và quản lý tác vụ. Mở lại DFT Console trên thiết bị.')
