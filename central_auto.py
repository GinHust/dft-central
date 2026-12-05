"""Optional extension for an existing V2 monitor behind Tailscale Serve.

No new HTTP service. Only an exact allowed Origin and an explicitly allowed
Tailscale user can use identity authentication. The monitor MUST bind loopback.
"""
import hashlib
import ipaddress
import json
import os
import pathlib
import re
import sys
import tempfile
import threading


def install(handler, source_file, origin, snapshot, ui_version):
    root = pathlib.Path(source_file).resolve().parent
    lock = threading.Lock()
    old_auth = handler.central_auth
    old_get, old_post = handler.do_GET, handler.do_POST
    old_options, old_summary = handler.do_OPTIONS, handler._central
    old_end_headers = handler.end_headers
    old_send_header = handler.send_header
    old_send = handler.send
    push_route = '/api/central-push'
    routes = ('/api/central-session', '/api/central-preferences', push_route)
    monitor = vars(sys.modules[handler.__module__])
    deliver = monitor.get('delivery_payload')
    if callable(deliver):
        def delivery_payload(event, count, token, subscription):
            payload = deliver(event, count, token, subscription)
            if subscription.get('_dft_console') != origin:
                return payload
            # Standard encrypted Web Push wakes the Console's own service worker.
            # Keep the device management token and native navigation out of it.
            notice = payload.get('notification') or payload
            return {'title': notice['title'], 'body': notice.get('body', ''),
                    'history_id': event.get('history_id'), 'serial': event.get('serial')}
        monitor['delivery_payload'] = delivery_payload

    def identity(self):
        if self.headers.get('Origin') != origin:
            return None
        try:
            # Never trust identity headers from clients reaching a LAN listener.
            if not ipaddress.ip_address(self.server.server_address[0]).is_loopback:
                return None
            if not ipaddress.ip_address(self.client_address[0]).is_loopback:
                return None
            login = self.headers.get('Tailscale-User-Login', '').strip().casefold()
            users = json.loads((root / '.central-users.json').read_text())
            if not isinstance(users, list) or not login or len(login) > 256:
                return None
            if login not in {u.casefold() for u in users if isinstance(u, str)}:
                return None
            return login
        except (OSError, ValueError, TypeError):
            return None

    def auth(self):
        return bool(identity(self)) or old_auth(self)

    def reply(self, code, data):
        self.central_verified = self.headers.get('Origin') == origin
        return self.send(code, json.dumps(data, ensure_ascii=False), 'application/json')

    def preferences(self, write=False):
        login = identity(self)
        if not login:
            return reply(self, 401, {'error': 'Tailscale identity required'})
        if self.path == '/api/central-session':
            return reply(self, 200, {'mode': 'tailscale', 'preferences': True})
        digest = hashlib.sha256((origin + '\n' + login).encode()).hexdigest()
        folder = root / '.central-preferences'
        filename = folder / (digest + '.json')
        try:
            with lock:
                current = {'revision': 0, 'preferences': {}}
                if filename.exists():
                    current = json.loads(filename.read_text())
                if write:
                    length = int(self.headers.get('Content-Length', '0'))
                    if self.headers.get_content_type() != 'application/json' or not 0 < length <= 2048:
                        return reply(self, 400, {'error': 'Invalid preferences request'})
                    body = json.loads(self.rfile.read(length))
                    patch = body.get('patch') if isinstance(body, dict) else None
                    if not isinstance(patch, dict) or not 1 <= len(patch) <= 3:
                        return reply(self, 400, {'error': 'Invalid preferences patch'})
                    for key, value in patch.items():
                        valid = (key in ('artOff', 'railCollapsed') and type(value) is bool) or (
                            key == 'interval' and type(value) is int and value in (0, 5, 10, 30))
                        if not valid:
                            return reply(self, 400, {'error': 'Unsupported preference'})
                    # Merge only changed fields, so two devices do not overwrite
                    # unrelated settings with an old full copy.
                    current['preferences'].update(patch)
                    current['revision'] += 1
                    folder.mkdir(mode=0o700, exist_ok=True)
                    fd, temp = tempfile.mkstemp(dir=folder, prefix='.pending-')
                    try:
                        with os.fdopen(fd, 'w') as output:
                            json.dump(current, output)
                            output.flush()
                            os.fsync(output.fileno())
                        os.replace(temp, filename)
                    finally:
                        if os.path.exists(temp):
                            os.unlink(temp)
                return reply(self, 200, current)
        except (ValueError, TypeError, KeyError):
            return reply(self, 400, {'error': 'Invalid preferences'})
        except OSError:
            return reply(self, 503, {'error': 'Preferences storage unavailable'})

    def console_push(self, write=False):
        if self.headers.get('Origin') != origin or not auth(self):
            return reply(self, 401, {'error': 'Monitor access required'})
        key = monitor.get('PUSH_PUBLIC')
        action = monitor.get('push_action')
        if not key or not callable(action) or not callable(deliver):
            return reply(self, 503, {'error': 'Monitor Web Push is unavailable'})
        if not write:
            return reply(self, 200, {'publicKey': key})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if self.headers.get_content_type() != 'application/json' or not 0 < length <= 8192:
                raise ValueError()
            data = json.loads(self.rfile.read(length))
            sub = data['subscription']
            subscription = {'endpoint': sub['endpoint'], 'keys': sub['keys'], '_dft_console': origin}
            status, result = action('/api/push/subscribe', {'subscription': subscription})
        except (ValueError, TypeError, KeyError):
            return reply(self, 400, {'error': 'Invalid subscription'})
        except OSError:
            return reply(self, 503, {'error': 'Unable to save subscription'})
        return reply(self, status, {'registered': True} if status == 200 else {'error': result.get('error')})

    def get(self):
        if self.path == push_route:
            return console_push(self)
        if self.path in routes:
            return preferences(self)
        return old_get(self)

    def post(self):
        if self.path == push_route:
            return console_push(self, True)
        if self.path == '/api/central-preferences':
            return preferences(self, True)
        return old_post(self)

    def options(self):
        if self.path in routes:
            if self.headers.get('Origin') != origin:
                return reply(self, 403, {'error': 'Origin denied'})
            self.central_verified = True
            self.send_response(204)
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization' if self.path == push_route else 'Content-Type')
            self.end_headers()
            return
        return old_options(self)

    def summary(self, preflight=False):
        if preflight or not identity(self):
            return old_summary(self, preflight)
        try:
            data = snapshot()
            jobs = data.get('jobs', [])
            result = {key: data.get(key) for key in (
                'cpu', 'threads', 'cores', 'physical_cores', 'ram', 'cpu_temperature',
                'disk', 'slots', 'updated', 'queue_error')}
            result['counts'] = {key: sum(job.get('state') == key for job in jobs) for key in (
                'running', 'queued', 'held', 'hold_review', 'finished')}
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
            font = '<style id="dft-console-font">html,body,h1,h2,h3,h4,p,button,input,select,textarea,table,dialog,svg text{font-family:Arial,"Segoe UI",sans-serif!important}</style>'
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
