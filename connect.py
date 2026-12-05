#!/usr/bin/env python3
"""Patch existing monitor.py; run once per machine, after every replacement if needed."""
import argparse, pathlib, re, shutil, secrets, os, ast
p=argparse.ArgumentParser(); p.add_argument('origin'); p.add_argument('--file',default='monitor.py'); p.add_argument('--embed',action='store_true'); a=p.parse_args()
if not re.fullmatch(r'https://[a-zA-Z0-9-]+\.github\.io',a.origin): p.error('Use https://USERNAME.github.io (no repository path)')
f=pathlib.Path(a.file).expanduser().resolve(); s=f.read_text(); key=f.with_name('.central-token')
if 'DFT_CENTRAL_PATCH_V1' in s: raise SystemExit('Already patched; restore original before changing settings.')
anchor='    def do_GET(self):\n'; assert s.count(anchor)==1, 'Unsupported code; unchanged'
header="self.send_header('X-Frame-Options','DENY');"; assert s.count(header)==1
if a.embed:
 s=s.replace(header,"self.send_header('X-Frame-Options','DENY') if self.path.split('?',1)[0]!='/' else None;")
 # Only document root can be embedded; all other response headers retain original rules.
 old='self.send_header(\'Content-Security-Policy\',"default-src'
 assert s.count(old)==1
 # Replace frame-ancestors in existing policy expression only.
 # Preserve complete policy for all paths by replacing only root policy string dynamically.
 s=s.replace("frame-ancestors 'none'; base-uri 'none'\")", "frame-ancestors 'none'; base-uri 'none'\".replace(\"frame-ancestors 'none'\", \"frame-ancestors 'self' "+a.origin+"\") if self.path.split('?',1)[0]=='/' else \"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; font-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'\")",1)
 assert "frame-ancestors 'self' "+a.origin in s
block='''    # DFT_CENTRAL_PATCH_V1
    def _central(self, preflight=False):
        origin = self.headers.get('Origin', '')
        if origin != CENTRAL_ORIGIN:
            return self.send(403, 'Origin denied')
        if preflight:
            self.send_response(204)
            self.send_header('Access-Control-Allow-Origin', origin)
            self.send_header('Access-Control-Allow-Methods', 'GET, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Authorization')
            self.send_header('Vary', 'Origin')
            self.end_headers(); return
        try:
            secret = SOURCE_FILE.with_name('.central-token').read_text().strip()
            valid = bool(secret) and hmac.compare_digest(self.headers.get('Authorization',''), 'Bearer '+secret)
        except (OSError, ValueError, TypeError): valid = False
        status=401; data={'error':'Unauthorized'}
        if valid:
            try:
                d=snapshot(); jobs=d.get('jobs',[])
                data={k:d.get(k) for k in ('cpu','threads','ram','cpu_temperature','disk','slots','updated','queue_error')}
                if isinstance(data.get('disk'),dict): data['disk']={k:data['disk'].get(k) for k in ('available_bytes','total_bytes')}
                data['counts']={k:sum(1 for j in jobs if j.get('state')==k) for k in ('running','queued','held','hold_review','finished')}
                data['counts']['success']=sum(1 for j in jobs if j.get('state')=='finished' and j.get('code')==0)
                data['counts']['failed']=sum(1 for j in jobs if j.get('state')=='finished' and j.get('code') not in (0,None))
                data['mpi_ranks']=sum(j.get('ranks') or 0 for j in d.get('mpi',[]))
                data['ui_version']=UI_VERSION
                status=200
            except Exception: status=503; data={'error':'Monitor unavailable'}
        body=json.dumps(data).encode()
        self.send_response(status); self.send_header('Access-Control-Allow-Origin',origin); self.send_header('Vary','Origin'); self.send_header('Cache-Control','no-store'); self.send_header('Content-Type','application/json'); self.send_header('Content-Length',str(len(body))); self.end_headers(); self.wfile.write(body)
    def do_OPTIONS(self):
        if self.path.split('?',1)[0]=='/api/central-summary': return self._central(True)
        return self.send(404,'Not found')
'''
s=s.replace('class Handler(BaseHTTPRequestHandler):','CENTRAL_ORIGIN = '+repr(a.origin)+'\n\nclass Handler(BaseHTTPRequestHandler):',1)
s=s.replace(anchor,block+anchor+"        if self.path.split('?',1)[0]=='/api/central-summary': return self._central()\n",1)
ast.parse(s)
if not key.exists():
 fd=os.open(key,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
 with os.fdopen(fd,'w') as out: out.write(secrets.token_urlsafe(32)+'\n')
bak=f.with_name(f.name+'.central-backup');
if bak.exists(): raise SystemExit('Backup exists; rename it before patching.')
shutil.copy2(f,bak); tmp=f.with_name(f.name+'.central-tmp'); tmp.write_text(s); shutil.copymode(f,tmp); os.replace(tmp,f)
print('Updated:',f,'\nBackup:',bak,'\nToken:',key.read_text().strip())
