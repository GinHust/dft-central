#!/usr/bin/env python3
"""Extend authenticated central API, retaining original handler validation."""
import pathlib,sys,ast,shutil,os
p=pathlib.Path(sys.argv[1] if len(sys.argv)>1 else 'monitor.py').resolve(); s=p.read_text()
if 'DFT_CENTRAL_V2' in s: sys.exit('Already upgraded')
assert 'DFT_CENTRAL_PATCH_V1' in s, 'Run connect.py first'
anchor='    def do_GET(self):\n'; assert s.count(anchor)==1
s=s.replace(anchor,'''    # DFT_CENTRAL_V2
    def central_auth(self):
        try:
            secret=SOURCE_FILE.with_name('.central-token').read_text().strip()
            return self.headers.get('Origin')==CENTRAL_ORIGIN and bool(secret) and hmac.compare_digest(self.headers.get('Authorization',''),'Bearer '+secret)
        except (OSError,ValueError,TypeError): return False
    def end_headers(self):
        if getattr(self,'central_verified',False):
            self.send_header('Access-Control-Allow-Origin',CENTRAL_ORIGIN)
            self.send_header('Vary','Origin')
        super().end_headers()
    def do_GET(self):
        if self.path=='/api/central-detail':
            self.central_verified=self.headers.get('Origin')==CENTRAL_ORIGIN
            if not self.central_auth(): return self.send(401,'Unauthorized')
            try: return self.send(200,json.dumps({**snapshot(),'ui_version':UI_VERSION}),'application/json')
            except Exception: return self.send(503,'Monitor unavailable')
''',1)
a="        if self.path.split('?',1)[0]=='/api/central-summary': return self._central(True)"; assert s.count(a)==1
s=s.replace(a,'''        if self.path in ('/api/central-detail','/api/central-control'):
            if self.headers.get('Origin')!=CENTRAL_ORIGIN: return self.send(403,'Origin denied')
            self.central_verified=True
            self.send_response(204); self.send_header('Access-Control-Allow-Methods','GET, POST, OPTIONS'); self.send_header('Access-Control-Allow-Headers','Authorization, Content-Type'); self.end_headers(); return
'''+a,1)
a="        if self.headers.get('Sec-Fetch-Site') == 'cross-site':"; assert s.count(a)==1
s=s.replace(a,'''        self.central_verified=False
        if self.path=='/api/central-control':
            self.central_verified=self.headers.get('Origin')==CENTRAL_ORIGIN
            if not self.central_auth(): return reply(401,{'error':'Unauthorized'})
            action=self.headers.get('X-DFT-Action','')
            # Action is conveyed in query-free URL via JSON wrapper; preserve original parser using BytesIO.
            try:
                import io
                length=int(self.headers.get('Content-Length','0'))
                if not 0<length<=32768 or self.headers.get_content_type()!='application/json': raise ValueError()
                envelope=json.loads(self.rfile.read(length)); action=envelope['action']; body=envelope['body']
                if action not in ('reorder','swap','cancel','hold','resume','rerun','push/status','push/read','push/clear'): raise ValueError()
                raw=json.dumps(body).encode(); self.rfile=io.BytesIO(raw); self.headers.replace_header('Content-Length',str(len(raw))); self.path='/api/'+action
            except (ValueError,TypeError,KeyError): return reply(400,{'error':'Invalid request'})
        if not self.central_verified and self.headers.get('Sec-Fetch-Site') == 'cross-site':''',1)
ast.parse(s); backup=p.with_name(p.name+'.v25-backup'); assert not backup.exists(), 'Backup already exists'; shutil.copy2(p,backup); tmp=p.with_name(p.name+'.v25-tmp');tmp.write_text(s);shutil.copymode(p,tmp);os.replace(tmp,p);print('Upgraded',p,'Backup:',backup)
