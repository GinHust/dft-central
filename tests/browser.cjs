const {chromium, webkit, devices} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const root = path.resolve(__dirname, '..');
const staticFiles = ['index.html','styles.css','heritage.css','qe-viewer.html','hosts.js','browser-access.js','app.js','telemetry.js','device-sync.js','device-notices.js','management-access.js','notice-data.js','notify-worker.js','updates.js','sw.js','manifest.webmanifest','icon.svg','lotus.svg','icon-180.png','icon-192.png','icon-512.png','banner.webp','waves.webp','pc.webp','truong.webp'];
let release = '26.86';
const server = http.createServer((req,res) => {
  const file = new URL(req.url,'http://local').pathname.slice(1) || 'index.html';
  if (!staticFiles.includes(file)) {res.writeHead(404);res.end();return;}
  const type = {'.html':'text/html','.css':'text/css','.js':'application/javascript','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png'};
  res.setHeader('Content-Type', type[path.extname(file)] || 'application/json');
  const contents=fs.readFileSync(path.join(root,file));
  res.end(['index.html','sw.js'].includes(file)?contents.toString().replaceAll('26.86',release):contents);
});
const snapshot = {
  cpu: 72.4, threads: 192, physical_cores: 96, cpu_model: 'AMD EPYC (test fixture)',
  ram: {used:96,total:256,percent:37.5},
  disk: {total_bytes:2*1024**4,available_bytes:768*1024**3},
  cpu_temperature:{celsius:68.5,critical:95,source:'Package sensor'},
  jobs:[{id:99,state:'running',command:'mpirun simulation',directory:'/home/user/simulation/test',elapsed:7200},{id:1,state:'queued',command:'queue one'},{id:2,state:'queued',command:'queue two'},{id:3,state:'queued',command:'queue three'},{id:100,state:'held',command:'held job'},{id:101,state:'finished',command:'finished job',code:0}],
  updated:'Test fixture', mpi:[{job_id:99,pid:1001,ranks:24,command:'mpirun simulation'}]
};
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox','--disable-gpu']});
  let revision=0, preferences={}, disconnected=false, unauthorized=false;
  const requests=[], errors=[];
  let offlineHost=null;
  const dataByHost=Object.fromEntries(['pc','truong'].map(id=>[id,structuredClone(snapshot)]));
  const notices=Object.fromEntries(['pc','truong'].map(id=>[id,{count:1,history:[{id:101,history_id:1,code:0,command:id+' notification',read:false}]}]));
  async function device(extra=false, options={}, setup, engine=browser){
    const context=await engine.newContext({viewport:{width:1440,height:900},serviceWorkers:'allow',...options});
    if (setup) await setup(context);
    await context.route('https://trgpc.tail9fca90.ts.net:8443/**',r=>r.abort('failed'));
    await context.route('https://*.tail9fca90.ts.net/**',async route=>{
      const request=route.request();requests.push({url:request.url(),headers:request.headers(),body:request.postDataJSON()});const subdomain=new URL(request.url()).hostname.split('.')[0],host=subdomain==='trgpc'?'truong':subdomain;
      if(disconnected||host===offlineHost)return route.abort('failed');
      const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
      if(new URL(request.url()).pathname==='/api/central-overview')return route.fulfill({status:404,headers,json:{}});
      if(unauthorized && new URL(request.url()).pathname.startsWith('/api/'))return route.fulfill({status:401,headers,body:JSON.stringify({error:'Unauthorized'})});
      if(new URL(request.url()).pathname==='/')return route.fulfill({status:200,headers:{...headers,'Content-Type':'text/html; charset=utf-8'},body:`<!doctype html><html lang="vi"><meta charset="utf-8"><style>body{font-family:Arial}</style><button id="native-test" onclick="this.textContent='Đã chạy trên máy chủ'">Chức năng gốc ${host}</button></html>`});
      let data;
      if(request.url().endsWith('/api/central-preferences')){
        const body=request.postDataJSON();
        if(body){preferences={...preferences,...body.patch};revision++}
        data={revision,preferences};
      }else if(request.url().endsWith('/api/central-reboot')){
        data={action:'enqueue',id:'900',delay_seconds:15};
      }else if(request.url().endsWith('/api/central-control')){
        const {action,body}=request.postDataJSON();
        const jobs=dataByHost[host].jobs;
        const job=jobs.find(j=>String(j.id)===String(body.id));
        if(action==='push/read'){notices[host].history.forEach(item=>{if(!body.history_id||body.history_id===item.history_id)item.read=true});notices[host].count=notices[host].history.filter(i=>!i.read).length}
        if(action==='push/clear'){notices[host].history=[];notices[host].count=0}
        if(job){
          if(action==='hold')job.state='held';if(action==='resume'||action==='rerun')job.state='queued';
          if(action==='cancel')dataByHost[host].jobs=jobs.filter(j=>j!==job);
          if(action==='reorder'){const others=jobs.filter(j=>j!==job),queued=others.filter(j=>j.state==='queued');queued.splice(body.position-1,0,job);dataByHost[host].jobs=[...others.filter(j=>j.state!=='queued'),...queued]}
          if(action==='swap'){const other=jobs.find(j=>String(j.id)===String(body.other)),a=jobs.indexOf(job),b=jobs.indexOf(other);[jobs[a],jobs[b]]=[jobs[b],jobs[a]]}
        }
        data=action.startsWith('push/')?notices[host]:{ok:true};
      } else data=dataByHost[host];
      await route.fulfill({status:200,headers,body:JSON.stringify(data)});
    });
    if(extra)await context.addInitScript(()=>{globalThis.DFTHosts=[{id:'pc',name:'PC',url:'https://pc.tail9fca90.ts.net'},{id:'truong',name:'truong',url:'https://trgpc.tail9fca90.ts.net'},{id:'hpc',name:'HPC mới',url:'https://hpc.tail9fca90.ts.net'}]});
    const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    await page.goto(base);await page.waitForFunction(()=>([...document.querySelectorAll('#machines .pill')].some(el=>el.textContent.includes('Trực tuyến')) && !busy));
    return {context,page};
  }
  async function checkOverview(page) {
    const issues = await page.evaluate(() => {
      const issues = [];
      const cards = [...document.querySelectorAll('#machines .machine')];
      const visible = element => {
        const r = element.getBoundingClientRect();
        return r.width && r.height && r.left >= -1 && r.right <= innerWidth+1 && r.top >= -1 && r.bottom <= innerHeight+1;
      };
      for (const element of document.querySelectorAll('header,#sidebar,#nav,main,#overview,#overview *')) {
        const style = getComputedStyle(element);
        if (['auto','scroll'].includes(style.overflowY) && element.scrollHeight > element.clientHeight + 1) issues.push('Vertical scrollbar: '+element.className);
      }
      const head=document.querySelector('header').getBoundingClientRect(), rail=document.querySelector('#sidebar').getBoundingClientRect(), main=document.querySelector('main').getBoundingClientRect();
      if (Math.abs(rail.top-head.bottom)>1 || Math.abs(rail.right-main.left)>1) issues.push('Gap between navigation and header or content');
      if (document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth) issues.push('Page overflow');
      for (const el of document.querySelectorAll('#machines .host-title,#totals .stat,#machines .hardware,#machines .job-tile,#machines .metric-detail,#machines .metric-dial')) {
        if (!visible(el)) issues.push('Outside viewport: '+el.className);
      }
      for (const card of cards) {
        const metrics = [...card.querySelectorAll('.metric-dial')];
        if (!metrics.every(el => el.getBoundingClientRect().top === metrics[0].getBoundingClientRect().top)) issues.push('Gauges wrap');
        for (const metric of metrics) {
          const reading = metric.querySelector('.metric-reading');
          const label = metric.querySelector('.metric-label');
          if (parseFloat(getComputedStyle(reading).fontSize) !== 22 || parseFloat(getComputedStyle(label).fontSize) < 16) issues.push('Small text');
          const range = document.createRange();
          range.selectNodeContents(reading);
          const textBox = range.getBoundingClientRect();
          const gauge = metric.querySelector('.gauge-face').getBoundingClientRect();
          const tile = metric.getBoundingClientRect();
          if (gauge.width < 80 || textBox.left < tile.left || textBox.right > tile.right || textBox.bottom > gauge.top + 1) issues.push('Gauge does not fit');
          if (metric.getBoundingClientRect().left < card.querySelector('.job-tile').getBoundingClientRect().right - 1) issues.push('Job overlap');
        }
        if (!visible(card)) issues.push('Card outside viewport');
      }
      for (const label of document.querySelectorAll('#nav .nav-label,.rail-mini-brand')) {
        if (label.clientWidth && label.scrollWidth > label.clientWidth + 1) issues.push('Clipped navigation: '+label.textContent);
      }
      return issues;
    });
    assert.deepEqual(issues,[],JSON.stringify(page.viewportSize()));
  }
  try {
    if(process.env.DFT_BADGE_ONLY){
      const session=await device(false,{serviceWorkers:'block'},async context=>{
        await context.addInitScript(()=>{
          window.badgeCalls=[];
          Object.defineProperty(navigator,'setAppBadge',{configurable:true,value:async count=>{badgeCalls.push(['set',count])}});
          Object.defineProperty(navigator,'clearAppBadge',{configurable:true,value:async()=>{badgeCalls.push(['clear'])}});
        });
      });
      try {
        const page=session.page;
        await page.waitForFunction(()=>state.pc.history && state.truong.history && badgeCalls.some(call=>call[0]==='set'&&call[1]===2));
        await page.evaluate(()=>select('notifications'));
        for(const [host,remaining] of [['pc',1],['truong',0]]){
          await page.locator(`[data-host="${host}"][data-push="clear"]`).click();
          await page.locator('#dialog-confirm').click();
          await page.waitForFunction(expected=>document.querySelector('#badge').hidden===!expected && Number(document.querySelector('#badge').textContent)===expected,remaining);
        }
        await page.waitForFunction(()=>badgeCalls.at(-1)?.[0]==='clear');
        assert.deepEqual(await page.evaluate(()=>badgeCalls.filter(call=>call[0]==='set'||call[0]==='clear').slice(-3)),[['set',2],['set',1],['clear']]);
        assert.deepEqual(errors,[]);
        console.log('PASS: iPhone app badge follows shared unread count and clears after both inboxes are emptied.');
      } finally {await session.context.close();}
      return;
    }
    if(process.env.DFT_REBOOT_ONLY){
      for(const viewport of [{width:1440,height:900},{width:440,height:956}]){
        const session=await device(false,{serviceWorkers:'block',viewport});
        try {
          await session.page.evaluate(()=>{select('queue');chooseWorkHost('truong')});
          await session.page.waitForFunction(()=>state.truong.ok && !!state.truong.detail);
          const button=session.page.locator('[data-reboot-host="truong"]');
          assert(await button.isEnabled());
          const before=requests.filter(r=>r.url.endsWith('/api/central-reboot')).length;
          await button.click();
          assert.match(await session.page.locator('#dialog-message').innerText(),/truong.*15 giây/);
          await session.page.locator('#dialog-cancel').click();
          assert.equal(requests.filter(r=>r.url.endsWith('/api/central-reboot')).length,before);
          await button.click();
          await session.page.locator('#dialog-confirm').click();
          await session.page.waitForFunction(()=>!operating && document.querySelector('#work-result').textContent.includes('#900'));
          const command=requests.filter(r=>r.url.endsWith('/api/central-reboot')).at(-1);
          assert.equal(command.url,'https://trgpc.tail9fca90.ts.net/api/central-reboot');
          assert.deepEqual(command.body,{action:'enqueue'});
          assert(await session.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
          await session.page.screenshot({path:path.join(root,'.preview',`reboot-queue-${viewport.width}.png`)});
        } finally {await session.context.close();}
      }
      assert.deepEqual(errors,[]);
      console.log('PASS: web reboot button confirms and submits only to selected machine on desktop and phone.');
      return;
    }
    const tabletEngine=process.env.DFT_IPAD_WEBKIT ? await webkit.launch() : browser;
    try {
      const fresh=await device(false,{...devices['iPad (gen 7)'],serviceWorkers:'block'},undefined,tabletEngine);
      try {
        assert(await fresh.page.locator('#overview').isVisible());
        assert.equal(await fresh.page.locator('#connection-status').isVisible(),false);
        assert.equal(await fresh.page.locator('#totals').count(),0);
        assert.equal(await fresh.page.locator('#machines .metric-reading').count(),8);
        const privateCalls=[], publicWrites=[];
        const cors={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type'};
        await fresh.page.evaluate(()=>{clearInterval(timer);return refresh()});
        await fresh.context.route('https://trgpc.tail9fca90.ts.net/api/**',r=>{
          const req=r.request();
          if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
          if(req.method()==='POST' && req.postDataJSON()?.action!=='push/status')publicWrites.push(req.postDataJSON());
          return r.fulfill({status:401,headers:cors,json:{error:'Unauthorized'}});
        });
        await fresh.context.route('https://trgpc.tail9fca90.ts.net:8443/api/**',r=>{
          const req=r.request(),path=new URL(req.url()).pathname;
          if(req.method()==='OPTIONS')return r.fulfill({status:204,headers:cors});
          privateCalls.push({path,auth:req.headers().authorization,action:req.postDataJSON()?.action});
          if(req.postDataJSON()?.action==='push/clear')return r.abort('failed');
          const data=path==='/api/central-session'?{mode:'tailscale',preferences:true}:path==='/api/central-control'?notices.truong:dataByHost.truong;
          return r.fulfill({headers:cors,json:data});
        });
        await fresh.page.evaluate(()=>{store.set('token:truong','obsolete-fixture-only');return refresh()});
        assert(await fresh.page.evaluate(()=>state.truong.ok && !!state.truong.detail && !!state.truong.history));
        assert.equal(privateCalls.filter(r=>r.path==='/api/central-session').length,1);
        assert(privateCalls.some(r=>r.path==='/api/central-detail') && privateCalls.some(r=>r.action==='push/status'));
        const counts=await fresh.page.evaluate(async()=>{
          try {await control(hosts.find(h=>h.id==='truong'),'push/clear',{through_id:0});return false;} catch {return true;}
        });
        assert(counts);
        assert(privateCalls.every(r=>!r.auth));
        assert.equal(privateCalls.filter(r=>r.action==='push/clear').length,1);
        assert.equal(publicWrites.length,0,'Replayed a failed write via Funnel');
        assert.equal(await fresh.page.locator('[data-machine="truong"] .host-title').getAttribute('href'),'https://trgpc.tail9fca90.ts.net/');
      } finally {await fresh.context.close();}
      const paired=await device(false,{...devices['iPad (gen 7)'],serviceWorkers:'block'},undefined,tabletEngine);
      try {
        const {context,page}=paired;
        const ticket='T'.repeat(43), grantKey='browser-session:https://trgpc.tail9fca90.ts.net';
        let issued=0, credential=null, refusedDetail=false;
        const attempts=[];
        context.on('request',req=>{if(req.url().includes('.ts.net'))attempts.push({url:req.url(),auth:req.headers().authorization})});
        await context.route('https://trgpc.tail9fca90.ts.net/api/**',r=>{
          const req=r.request(),path=new URL(req.url()).pathname, auth=req.headers().authorization;
          const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
          if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
          if(path==='/api/central-gate') return r.fulfill({headers,json:{locked:true}});
          if(path==='/api/central-browser' && req.method()==='GET')
            return r.fulfill({status:credential===auth?200:401,headers,json:{approved:credential===auth,admin:false}});
          if(path==='/api/central-browser' && req.method()==='POST'){
            assert.deepEqual(req.postDataJSON(),{action:'link',ticket,name:'iPad',batch:''});
            issued++;
            if(!credential) credential=auth;
            return r.fulfill({status:credential===auth ? 200 : 410,headers,json:{approved:credential===auth}});
          }
          if(!credential || auth!==credential || (refusedDetail && path==='/api/central-detail')) return r.fulfill({status:401,headers,json:{}});
          return r.fulfill({headers,json:path==='/api/central-control'?notices.truong:dataByHost.truong});
        });
        await page.evaluate(()=>refresh());
        assert.equal(issued,0);
        assert.equal(await page.locator('[data-pair-host],#browser-approval').count(),0);
        await page.goto(base+'/#connect=truong.'+ticket);
        await page.waitForFunction(()=>state.truong.ok && state.truong.detail && state.truong.history);
        assert.equal(new URL(page.url()).hash,'');
        assert.match(credential,/^Bearer dftb1[.][A-Za-z0-9_-]{43}$/);
        const saved=await page.evaluate(k=>store.get(k),grantKey);
        assert(saved.approved);
        await page.reload();
        await page.waitForFunction(()=>state.truong.ok && !!state.truong.detail);
        await page.goto(base+'/?release=next#connect=truong.'+ticket);
        await page.waitForFunction(()=>!location.hash && state.truong.ok && !!state.truong.detail);
        assert.equal(issued,1);
        refusedDetail=true;
        await page.evaluate(()=>refresh());
        assert.deepEqual(await page.evaluate(k=>store.get(k),grantKey),saved);
        assert(attempts.every(r=>r.auth!==credential || new URL(r.url).origin==='https://trgpc.tail9fca90.ts.net'));
        assert(attempts.every(r=>!r.url.includes(ticket) && !r.url.includes(credential.slice(7))));
        // Existing installations retain the old release's record, without a new link.
        await page.evaluate(({key,value})=>store.set(key,{credential:value,approved:true,code:'ABCD-2345'}),{key:grantKey,value:credential.slice(7)});
        refusedDetail=false;
        await page.reload();await page.waitForFunction(()=>state.truong.ok && !!state.truong.detail);
        assert.equal(issued,1);
        // Once the host is locked, an obsolete legacy token cannot bypass the browser gate.
        const legacy='fixture-legacy', mutation=[];
        await context.route('https://trgpc.tail9fca90.ts.net/api/**',async route=>{
          const req=route.request();
          if(req.method()==='OPTIONS')return route.fallback();
          const path=new URL(req.url()).pathname, auth=req.headers().authorization;
          if(req.postDataJSON()?.action==='hold') mutation.push(auth);
          const ok=auth==='Bearer '+legacy && path==='/api/central-detail';
          return route.fulfill({status:ok?200:401,headers:{'Access-Control-Allow-Origin':base},json:ok?dataByHost.truong:{}});
        });
        await page.evaluate(async legacy=>{
          store.set('token:truong',legacy);
          const h=hosts.find(x=>x.id==='truong');
          await fetchHost(h,h.url,'/api/central-detail').catch(()=>{});
          await fetchHost(h,h.url,'/api/central-control',{action:'hold',body:{id:'fixture'}}).catch(()=>{});
        },legacy);
        assert.deepEqual(mutation,[credential]);
      } finally {await paired.context.close();}
      for (const desktopUA of [false,true]) {
        const profile={...devices['iPad (gen 7)'],serviceWorkers:'block'};
        if (desktopUA) profile.userAgent='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
        const context=await tabletEngine.newContext(profile);
        try {
          await context.addInitScript(desktop=>{
            Object.defineProperty(navigator,'standalone',{get:()=>true});
            if(desktop) {
              Object.defineProperty(navigator,'platform',{get:()=>'MacIntel'});
              Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5});
            }
            // A launcher installed before this release must also start live.
            localStorage.setItem('ui:ipad-live','false');
          },desktopUA);
          let hpOnline=true, running=3, sendFolders=true;
          const project='test/InSeCl (copy)/PBE/0.0 percent';
          const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type'};
          const reads=[];
          await context.route('https://*.tail9fca90.ts.net*/**',route=>{
            const req=route.request(),url=new URL(req.url());
            if(url.pathname==='/') return route.fulfill({headers:{'Content-Type':'text/html'},body:'<title>Monitor</title>'});
            if(req.method()==='OPTIONS') return route.fulfill({status:204,headers});
            reads.push({path:url.pathname,method:req.method(),auth:req.headers().authorization});
            if(url.pathname!=='/api/central-overview') return route.fulfill({status:401,headers,json:{}});
            const hp=url.hostname.startsWith('trgpc.');
            if(hp && !hpOnline) return route.abort();
            return route.fulfill({headers,json:{schema:'dft-overview-v1',cpu:hp?87:21,threads:hp?72:16,
              ram:{used:7.8,total:62.8},disk:{available_bytes:36,total_bytes:914},cpu_temperature:{celsius:89},
              counts:{running:hp?running:1,queued:hp?1:0},queue_error:false,
              ...(sendFolders?{folders:{running:hp?project:'PC/project',queued:hp?'test/InSeCl (copy)/PBE':null}}:{})}});
          });
          const page=await context.newPage();
          await page.goto(base);
          const hp=page.locator('[data-machine="truong"]');
          await page.waitForFunction(()=>state.pc.publicView && state.truong.publicView && !busy);
          assert.equal(await hp.locator('[data-metric="cpu"] .metric-reading').innerText(),'87%');
          assert.equal(await hp.locator('.job-count').first().innerText(),'3');
          assert.equal(await hp.locator('.running .job-name').textContent(),project);
          assert.equal(await hp.locator('.queued .job-name').textContent(),'test/InSeCl (copy)/PBE');
          assert.equal(await hp.locator('.last-job').count(),0);
          assert.equal(await hp.locator('.running .job-name').evaluate(e=>getComputedStyle(e).fontWeight),'400');
          assert((await hp.locator('.running .job-name').evaluate(e=>getComputedStyle(e).fontFamily)).startsWith('Arial'));
          assert.equal(await hp.locator('a').count(),1);
          assert.equal(await page.locator('#scope-tabs').count(),0);
          sendFolders=false;
          await page.waitForFunction(()=>document.querySelector('[data-machine=truong] .running .missing-folder'));
          sendFolders=true;
          await page.waitForFunction(()=>!document.querySelector('[data-machine=truong] .running .missing-folder'));
          assert.equal(await page.locator('[data-metric]').count(),8);
          assert(await page.locator('#overview').isVisible());
          assert.equal(await page.locator('#ipad-live,#ipad-launcher,[data-pair-host]').count(),0);
          assert.equal(await page.locator('#action-dialog').isVisible(),false);
          assert.equal(await page.locator('#link-status').isVisible(),false);
          assert(!reads.some(r=>r.auth || r.path==='/api/central-browser' || r.path==='/api/central-detail'));
          const protectedReads=reads.filter(r=>r.path==='/api/central-detail').length;
          running=4;
          await page.waitForFunction(()=>state.truong.data.counts.running===4);
          assert.equal(reads.filter(r=>r.path==='/api/central-detail').length,protectedReads);
          assert.equal(await hp.locator('.host-title').getAttribute('href'),'https://trgpc.tail9fca90.ts.net/');
          assert.equal(await hp.locator('.job-row.running').getAttribute('href'),'https://trgpc.tail9fca90.ts.net/');
          await hp.getByRole('button',{name:'Tắt thông báo từ truong'}).click();
          await page.waitForFunction(()=>localStorage.getItem('ui:notice-host:truong')==='false');
          assert.equal(await hp.locator('.overview-notice-toggle').getAttribute('aria-pressed'),'false');
          hpOnline=false;
          await page.waitForFunction(()=>!state.truong.ok && state.pc.ok);
          assert(await hp.getByRole('link',{name:'Mở ứng dụng truong'}).isVisible());
          assert.match(await hp.innerText(),/Số liệu đã lưu/);
          hpOnline=true;
          await page.evaluate(()=>dispatchEvent(new Event('online')));
          await page.waitForFunction(()=>state.truong.ok);
          await page.reload();
          await page.waitForFunction(()=>state.pc.ok && state.truong.ok);
          assert(!reads.some(r=>r.auth || r.path==='/api/central-browser'));
          assert.equal(await page.locator('[data-machine="truong"] .host-title').getAttribute('href'),'https://trgpc.tail9fca90.ts.net/');
          await page.locator('[data-machine="truong"] .host-title').click();
          await page.waitForURL('https://trgpc.tail9fca90.ts.net/');
          await page.goto(base+'/?may=pc',{waitUntil:'commit'});
          await page.waitForURL('https://pc.tail9fca90.ts.net/');
        } finally { await context.close(); }
      }
      const phone=await device(false,{...devices['iPhone 13'],serviceWorkers:'block'},undefined,tabletEngine);
      try {
        await phone.page.evaluate(()=>select('tasks'));
        await phone.page.locator('#work-filters summary').click();
        const input=phone.page.locator('#search');
        const before=await phone.page.evaluate(()=>visualViewport.scale);
        await input.focus();
        assert.equal(await input.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)),16);
        assert.equal(await phone.page.evaluate(()=>visualViewport.scale),before);
        assert(await phone.page.locator('.header-slogan').isVisible());
        assert(await phone.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      } finally {await phone.context.close();}
      // Two fresh Safari installations observe the same monitor as a desktop manager.
      const savedJobs=structuredClone(dataByHost.truong.jobs);
      const guests=[];
      let sharing=true, queueFault=false;
      try {
        for(const profile of ['iPhone 13','iPad (gen 7)']){
          const context=await tabletEngine.newContext({...devices[profile],serviceWorkers:'block'});
          guests.push(context);
          await context.addInitScript(()=>Object.defineProperty(navigator,'standalone',{get:()=>true}));
          await context.route('https://*.tail9fca90.ts.net*/**',r=>{
            const req=r.request(),url=new URL(req.url()),hp=url.hostname.startsWith('trgpc.');
            const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'Content-Type,Authorization'};
            if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
            if(url.pathname!=='/api/central-overview')return r.fulfill({status:401,headers,json:{}});
            assert.equal(req.headers().authorization,undefined);
            const allowed=hp && sharing;
            const jobs=hp?dataByHost.truong.jobs:[];
            const rows=jobs.map(({id,state,code,elapsed,directory})=>({id:String(id),state,code,elapsed,directory:directory?.replace(/^\/home\/[^/]+\//,'') || null}));
            return r.fulfill({headers,json:{schema:'dft-overview-v1',shared_work:allowed,queue_error:hp&&queueFault,
              counts:{running:1,queued:jobs.filter(j=>j.state==='queued').length},...(allowed && url.searchParams.has('work')?{work:queueFault?null:rows}:{})}});
          });
          const page=await context.newPage();page.setDefaultTimeout(12000);
          await page.goto(base+'/?muc=queue&host=truong');
          await page.waitForFunction(()=>document.querySelector('#jobtable tbody tr')?.innerText.includes('#1'));
        }
        const pages=guests.map(c=>c.pages()[0]);
        const ids=page=>page.locator('#jobtable tbody tr td:first-child').allTextContents();
        const manager=await device();
        try {
          await manager.page.evaluate(()=>{chooseWorkHost('truong');select('queue');chooseWorkHost('truong')});
          await manager.page.locator('[data-id="2"][data-action="up"]').click();
          await manager.page.locator('#dialog-confirm').click();
          for(const page of pages){
            await page.waitForFunction(()=>Array.from(document.querySelectorAll('#jobtable tbody td:first-child'), c=>c.textContent).join(',')==='#100,#2,#1,#3');
            assert.deepEqual(await ids(page),['#100','#2','#1','#3']);
            assert.equal(await page.locator('#jobtable [data-action]').count(),0);
            assert.equal(await page.locator('#clear-history').isDisabled(),true);
            await page.evaluate(()=>select('history'));
            await page.waitForFunction(()=>document.querySelector('#jobtable tbody td')?.textContent==='#101');
          }
          await manager.page.evaluate(()=>select('history'));
          await manager.page.locator('#clear-history').click();await manager.page.locator('#dialog-confirm').click();
          for(const page of pages)await page.waitForFunction(()=>document.getElementById('jobtable').textContent.includes('Chưa có tác vụ đã kết thúc'));
          dataByHost.truong.jobs.push({id:0,state:'finished',code:2,directory:'/home/user/Si mới/PBE',elapsed:62});
          for(const page of pages){
            await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
            await page.waitForFunction(()=>document.getElementById('jobtable').textContent.includes('Si mới/PBE'));
            assert.match(await page.locator('#jobtable').innerText(),/Lỗi 2/);
            assert(!((await page.locator('#jobtable').innerText()).includes('/home/user')));
            assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
          }
          queueFault=true;
          await pages[0].waitForFunction(()=>document.getElementById('workhint').textContent.includes('chưa đọc được hàng đợi TSP'));
          assert.match(await pages[0].locator('#jobtable').innerText(),/Chưa nhận được danh sách/);
          queueFault=false;sharing=false;
          await pages[1].waitForFunction(()=>document.getElementById('workhint').textContent.includes('chưa chia sẻ'));
          assert.doesNotMatch(await pages[1].locator('#jobtable').innerText(),/Si mới/);
        } finally {await manager.context.close();}
        console.log('PASS: managed reorder and deletion reached fresh iPhone and iPad; resume, failed jobs, empty queues and sharing revocation.');
      } finally {dataByHost.truong.jobs=savedJobs;for(const ctx of guests)await ctx.close();}
      const controlClients=[], tickets=new Map(), credentials=new Map(), writes=[];
      const originals=structuredClone(dataByHost);
      try {
        const manager=await device();controlClients.push(manager);
        const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'Content-Type,Authorization','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
        await manager.context.route('**/api/central-session',route=>
          route.fulfill({headers,json:{mode:'browser',preferences:true}}));
        await manager.context.route('**/api/central-browser',route=>{
          if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
          const host=new URL(route.request().url()).hostname;
          const ticket=require('node:crypto').randomBytes(32).toString('base64url');
          assert.equal(route.request().postDataJSON().action,'invite');tickets.set(ticket,host);
          return route.fulfill({headers,json:{ticket,expires_in:600}});
        });
        await manager.page.evaluate(()=>{select('settings');document.getElementById('management-access').open=true});
        for(const profile of ['iPhone 13','iPad (gen 7)']){
          await manager.page.locator('#create-access').click();
          await manager.page.locator('#dialog-confirm').click();
          await manager.page.locator('#access-output:visible').waitFor();
          const link=await manager.page.locator('#access-url').inputValue();
          assert.match(link,/#manage=pc\.[\w-]{43}~truong\.[\w-]{43}$/);
          const client=await device(false,{...devices[profile],serviceWorkers:'block'},async ctx=>{
            await ctx.addInitScript(()=>Object.defineProperty(navigator,'standalone',{get:()=>true}));
          },tabletEngine);
          controlClients.push(client);
          await client.context.route('https://*.tail9fca90.ts.net/**',async route=>{
            const req=route.request(),u=new URL(req.url()),auth=req.headers().authorization;
            if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
            const body=req.postDataJSON();
            if(u.pathname==='/api/central-browser' && body?.action==='link' && tickets.get(body.ticket)===u.hostname){
              assert.match(auth,/^Bearer dftb1\.[\w-]{43}$/);
              credentials.set(auth,u.hostname);tickets.delete(body.ticket);
              return route.fulfill({headers,json:{approved:true}});
            }
            if(!auth || credentials.get(auth)!==u.hostname){
              if(u.pathname==='/api/central-overview')return route.fulfill({headers,json:{schema:'dft-overview-v1',shared_work:true,counts:{queued:1},...(u.search?{work:[]}:{}),queue_error:false}});
              return route.fulfill({status:401,headers,json:{}});
            }
            if(u.pathname==='/api/central-control' && body && !body.action.startsWith('push/')){
              writes.push([profile,u.hostname,body.action]);assert.equal(typeof body.body.id,'string');
              if(body.body.expected)assert(body.body.expected.every(id=>typeof id==='string'));
            }
            return route.fallback();
          });
          const page=client.page;
          if (profile==='iPhone 13') {
            await page.goto(link);
            assert.equal(await page.locator('#access-input').inputValue(),link);
            assert.equal(new URL(page.url()).hash,'');
            assert(!await page.evaluate(()=>DFTBrowser.credential(hosts[0])));
          } else {
            await page.goto(base+'/?muc=queue&host=truong');
            await page.locator('[data-manage-host=truong]').click();
            await page.locator('#access-input').fill(link);
          }
          await page.locator('#access-form button[type=submit]').click();
          await page.waitForFunction(()=>state.pc.detail && state.truong.detail);
          await page.reload();
          await page.waitForFunction(()=>state.pc.detail && state.truong.detail);
        }
        const [desktop,phone,ipad]=controlClients.map(client=>client.page);
        async function command(page,section,id,action,other){
          await page.evaluate(s=>{select(s);chooseWorkHost('truong')},section);
          const table=section==='mpi'?'#mpi-table':'#jobtable';
          await page.locator(table+' [data-id="'+id+'"][data-action="'+action+'"]').click();
          if(other){await page.locator('#dialog-input').fill(other);await page.locator('#dialog-confirm').click();}
          await page.locator('#dialog-confirm').click();
          await page.locator('#work-result:visible').waitFor();
          assert.match(await page.locator('#work-result').innerText(),/truong đã xác nhận/);
          await page.waitForFunction(()=>!operating);
        }
        await command(phone,'queue',1,'hold');
        await ipad.waitForFunction(()=>state.truong.detail.jobs.find(j=>j.id===1)?.state==='held');
        await command(ipad,'queue',1,'resume');
        await phone.waitForFunction(()=>state.truong.detail.jobs.find(j=>j.id===1)?.state==='queued');
        await command(phone,'queue',2,'up');
        await command(ipad,'queue',2,'down');
        await command(phone,'queue',3,'swap','1');
        await command(ipad,'history',101,'rerun');
        await command(phone,'mpi',99,'cancel');
        await command(ipad,'queue',3,'cancel');
        await desktop.waitForFunction(()=>!state.truong.detail.jobs.some(j=>j.id===99 || j.id===3));
        assert.deepEqual(dataByHost.pc,originals.pc);
        assert.equal(writes.length,8);assert(writes.every(([,host])=>host.startsWith('trgpc.')));
        dataByHost.truong.jobs.push({id:210,state:'finished',directory:'DFT/Si',command:'finished',pid:'',code:0});
        await ipad.evaluate(()=>{select('history');chooseWorkHost('truong')});
        await ipad.locator('#jobtable [data-id="210"]').first().waitFor();
        await ipad.locator('#clear-history').click();await ipad.locator('#dialog-confirm').click();
        await ipad.locator('#work-result:visible').waitFor();
        assert.match(await ipad.locator('#work-result').innerText(),/Đã xóa 1 bản ghi/);
        await phone.waitForFunction(()=>!state.truong.detail.jobs.some(j=>j.id===210));
        assert.equal(dataByHost.pc.jobs.filter(j=>j.state==='finished').length,1);
        assert.equal(tickets.size,0);
        console.log('PASS: iPhone and iPad activated from the desktop UI, retained independent keys after reload, executed job and MPI commands, cleared only the selected host history, synchronized to peers.');
      } finally {
        for(const c of controlClients)await c.context.close();
        Object.assign(dataByHost,originals);
      }
      // iPhone Home Screen with empty storage. APNs is substituted with a gesture-checking PushManager.
      const iosPush=await device(false,{...devices['iPhone 13'],serviceWorkers:'block'},async context=>{
        await context.addInitScript(()=>{
          Object.defineProperty(navigator,'standalone',{value:true});
          const api={permission:'default',synchronousTap:false,attempts:[],subscriptions:new Map()};
          window.phonePush=api;
          Object.defineProperty(window,'Notification',{configurable:true,value:{
            get permission(){return api.permission;},requestPermission:async()=>api.permission
          }});
          Object.defineProperty(window,'PushManager',{configurable:true,value:function PushManager(){}});
          const workers=new EventTarget();
          workers.register=async script=>{
            const host=new URL(script,location.href).searchParams.get('host');
            return {active:{state:'activated'},update:async()=>{},pushManager:{
              async getSubscription(){return api.subscriptions.get(host)||null;},
              async subscribe(){
                api.attempts.push([host,api.synchronousTap]);
                if (!api.synchronousTap) throw new DOMException('Tap required','NotAllowedError');
                api.permission='granted';
                const sub={toJSON:()=>({endpoint:'https://web.push.apple.com/fixture-'+host,keys:{}})};
                api.subscriptions.set(host,sub);return sub;
              }
            }};
          };
          workers.getRegistration=async()=>null;
          Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:workers});
        });
      },tabletEngine);
      try {
        const {context,page}=iosPush,posts=[];
        let rejectHP=true;
        const key=require('node:crypto').createECDH('prime256v1').generateKeys().toString('base64url');
        await context.route(/\/api\/central-(overview-)?push$/,r=>{
          const req=r.request(),url=new URL(req.url()),host=url.hostname.split('.')[0];
          const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
          if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
          if(!url.pathname.includes('overview'))return r.fulfill({status:401,headers,json:{}});
          assert(!req.headers().authorization);
          if(req.method()==='GET')return r.fulfill({headers,json:{publicKey:key}});
          posts.push(host);
          if(rejectHP && host==='truong')return r.fulfill({status:503,headers,json:{}});
          return r.fulfill({headers,json:{registered:true}});
        });
        await page.evaluate(()=>select('notifications'));
        await page.waitForFunction(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/api/central-overview-push')).length>=2);
        const tap=()=>page.evaluate(()=>{phonePush.synchronousTap=true;document.getElementById('enable-notices').click();phonePush.synchronousTap=false;});
        await tap();
        await page.waitForFunction(()=>phonePush.attempts.some(([h,gesture])=>h==='truong' && !gesture));
        assert.deepEqual(await page.evaluate(()=>phonePush.attempts[0]),['pc',true]);
        assert(await page.locator('#enable-notices').isVisible());
        await tap();
        await page.waitForFunction(()=>document.getElementById('device-notice-status').textContent.includes('Web Push chưa sẵn sàng'));
        assert.equal(posts.filter(id=>id==='pc').length,1);
        rejectHP=false;await tap();
        await page.waitForFunction(()=>document.getElementById('device-notice-status').textContent.match(/Đã bật gửi nền · Tổng quan/g)?.length===2);
        assert.deepEqual(posts,['pc','truong','truong']);
        assert(await page.locator('#enable-notices').isHidden());
        await page.evaluate(()=>{phonePush.permission='denied';DFTDeviceNotices.render();});
        assert.match(await page.locator('#device-notice-status').innerText(),/Cài đặt → Thông báo → DFT Console/);
        console.log('PASS: simulated iPhone system tap, public monitor fallback, independent retry after refusal, and per-host confirmation.');
      } finally {await iosPush.context.close();}
      console.log('PASS: fresh Home Screen and old iPad launcher settings, anonymous live gauges, offline recovery, native deep links and desktop-style iPad UA.');
    } finally {if(tabletEngine!==browser)await tabletEngine.close();}
    const desktopStart=requests.length;
    const a=await device(),b=await device();
    for(const [view,target] of [['tasks','#jobtable .source-name'],['queue','#jobtable .source-name'],['history','#jobtable .source-name'],['mpi','#mpi-table .source-name'],['notifications','#notices .notice-source'],['settings','#resources .resource-card h3']]){
      await a.page.evaluate(view=>select(view),view);
      assert.equal(await a.page.getByRole('tab',{name:'Toàn hệ thống'}).getAttribute('aria-selected'),'true');
      assert.deepEqual(new Set(await a.page.locator(target).allTextContents()),new Set(['PC','truong']));
      assert(await a.page.locator('[role="tabpanel"]:visible .status-chip svg').count()>0);
      await a.page.getByRole('tab',{name:'PC',exact:true}).click();
      assert.equal(new URL(a.page.url()).searchParams.get('host'),'pc');
      if(view==='settings') assert.deepEqual(await a.page.locator('#resources .resource-card h3').allTextContents(),['PC']);
      else if(view==='notifications') assert.deepEqual(await a.page.locator('.notice-card .notice-source').allTextContents(),['PC']);
      else assert.equal(await a.page.locator('#host-panel [data-host="truong"]').count(),0);
      await a.page.getByRole('tab',{name:'Toàn hệ thống'}).click();
    }
    await a.page.evaluate(()=>select('tasks'));
    // Every action for a queue entry must be discoverable with one click on every screen.
    for (const [width,height] of [[1366,768],[1024,768],[390,844],[320,720]]) {
      await a.page.setViewportSize({width,height});
      const row=a.page.locator('tr').filter({has:a.page.locator('[data-host="pc"][data-id="1"][data-action="hold"]')});
      const actions=row.locator('.row-actions button');
      assert.deepEqual(await actions.allTextContents(),['Tạm giữ','Lên','Xuống','Hoán đổi','Xóa']);
      assert.equal(await row.locator('summary,details').count(),0);
      const fits=await actions.evaluateAll(buttons=>buttons.every(button=>{
        const r=button.getBoundingClientRect(), cell=button.closest('td').getBoundingClientRect();
        return r.width>0 && r.height>0 && r.left>=cell.left-1 && r.right<=cell.right+1 && r.right<=innerWidth+1;
      }));
      assert(fits,'Action group overflow at '+width);
    }
    await a.page.setViewportSize({width:1440,height:900});
    // Exercise failed and unclassified completions as well as held tasks, and require a distinct visual signal for each job state.
    const extraStatuses=[{id:9001,state:'finished',code:7},{id:9002,state:'finished',code:null},{id:9003,state:'hold_review'}];
    dataByHost.pc.jobs.push(...extraStatuses);
    await a.page.evaluate(()=>refresh());
    await a.page.waitForFunction(()=>state.pc.detail?.jobs.some(job=>job.id===9003));
    const signals=await a.page.locator('#jobtable [data-status]').evaluateAll(nodes=>Object.fromEntries(nodes.map(el=>[el.dataset.status,[getComputedStyle(el).color,el.querySelector('path')?.getAttribute('d')]])));
    const types=['running','queued','held','hold_review','success','failed','finished'];
    assert(types.every(type=>signals[type]?.[1]));
    assert.equal(new Set(types.map(type=>signals[type][0])).size,types.length);
    assert.equal(new Set(types.map(type=>signals[type][1])).size,types.length);
    dataByHost.pc.jobs=dataByHost.pc.jobs.filter(job=>!extraStatuses.includes(job));
    await a.page.evaluate(()=>refresh());
    await a.page.locator('#work-filters summary').click();
    await a.page.locator('#jobfilter').selectOption('queued');
    await a.page.locator('#search').fill('queue one');
    assert.equal(await a.page.locator('#jobtable tbody tr').count(),2);
    await a.page.getByRole('tab',{name:'truong',exact:true}).click();
    assert.equal(await a.page.locator('#search').inputValue(),'queue one');
    assert.equal(await a.page.locator('#jobtable tbody tr').count(),1);
    await a.page.getByRole('tab',{name:'Toàn hệ thống'}).click();
    await a.page.locator('#history-menu summary').click();
    await a.page.locator('[data-clear-host="pc"]').click();
    assert.match(await a.page.locator('#dialog-message').innerText(),/trên PC/);
    await a.page.locator('#dialog-cancel').click();
    await a.page.evaluate(()=>select('overview'));
    await a.page.emulateMedia({reducedMotion:'reduce'});
    const slogan=a.page.locator('.slogan-copy span').first();
    const beforeX=(await slogan.boundingBox()).x;
    await a.page.waitForTimeout(350);
    assert((await slogan.boundingBox()).x<beforeX-1,'Visible slogan text did not move');
    assert.equal(await a.page.locator('#slogan-toggle').count(),0);
    assert.equal(await a.page.locator('.trend-row,#scope-label').count(),0);
    await a.page.emulateMedia({reducedMotion:'no-preference'});
    const pushDevice=await device();
    try {
      const {context,page}=pushDevice;
      const linked=[];
      const keys={};
      for (const id of ['pc','truong']) {
        const ecdh=require('node:crypto').createECDH('prime256v1');
        keys[id]=ecdh.generateKeys().toString('base64url');
      }
      await context.route('**/api/central-push',route=>{
        const req=route.request(),id=new URL(req.url()).hostname.split('.')[0];
        const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'};
        if(req.method()==='OPTIONS') return route.fulfill({status:204,headers});
        if(req.method()==='POST') linked.push([id,req.postDataJSON().subscription.endpoint]);
        return route.fulfill({headers,json:req.method()==='GET'?{publicKey:keys[id]}:{registered:true}});
      });
      await context.grantPermissions(['notifications'],{origin:base});
      await page.evaluate(()=>{
        PushManager.prototype.getSubscription=async()=>null;
        PushManager.prototype.subscribe=async function(options) {
          const value=options.applicationServerKey;
          const key=btoa(String.fromCharCode(...value)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
          return {toJSON:()=>({endpoint:'https://fixture.invalid/'+key,keys:{}})};
        };
        select('notifications');
      });
      await page.locator('#enable-notices').click();
      await page.waitForFunction(()=>document.querySelector('#device-notice-status').textContent.match(/Đã bật gửi nền/g)?.length===2);
      assert.deepEqual(linked.sort(),Object.keys(keys).sort().map(id=>[id,'https://fixture.invalid/'+keys[id]]));
      const scopes=await page.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).map(r=>new URL(r.scope).pathname).sort());
      assert(scopes.includes('/notify/pc/') && scopes.includes('/notify/truong/'));
      notices.pc.history[0].time='2026-01-01T12:00:00Z';
      Object.assign(notices.truong.history[0],{id:0,title:'Tác vụ kết thúc',directory:'/home/group/Vật liệu/PBE/<strain>',finished_at:'2026-01-02T12:00:00Z',time:'2026-01-02T12:00:04Z'});
      await page.evaluate(()=>refresh());
      assert.deepEqual(await page.locator('.notice-card .notice-source').allTextContents(),['truong','PC']);
      const card=page.locator('.notice-card').first();
      assert.match(await card.innerText(),/Tác vụ #0/);
      assert.match(await card.innerText(),/Vật liệu\/PBE\/<strain>/);
      assert.equal(await card.locator('time').getAttribute('datetime'),'2026-01-02T12:00:00.000Z');
      assert.match(await page.locator('.notice-card').nth(1).innerText(),/Thời gian/);
      const worker=context.serviceWorkers().find(w=>w.url().includes('host=truong'));
      await page.close();
      const delivery=await worker.evaluate(async()=>{
        let shown;
        self.registration.showNotification=async(title,options)=>{shown={title,tag:options.tag};};
        let pending;
        const event=new Event('push');
        event.data={json:()=>({title:'Tác vụ hoàn thành',history_id:18})};
        event.waitUntil=work=>{pending=work};
        self.dispatchEvent(event);
        await pending;
        return shown;
      });
      assert.deepEqual(delivery,{title:'truong · Tác vụ hoàn thành',tag:'dft-truong-18'});
      const opened=await worker.evaluate(async()=>{
        let pending,target;
        self.clients.matchAll=async()=>[];
        self.clients.openWindow=async url=>{target=url};
        const click=new Event('notificationclick');
        click.notification={data:{overview:true,host:'truong'},close(){}};
        click.waitUntil=work=>{pending=work};
        self.dispatchEvent(click);await pending;
        return new URL(target).search;
      });
      assert.equal(opened,'');
      const guest=await worker.evaluate(async()=>{
        let shown,pending,target;
        self.registration.showNotification=async(title,options)=>{shown={title,...options};};
        const payload={job_id:'0',history_id:47,overview:true,directory:'Dự án/Si/PBE',code:2,
          finished_at:'2026-01-02T12:00:00Z',time:'2026-01-02T12:01:00Z'};
        for(let attempt=0;attempt<2;attempt++){
          const e=new Event('push');e.data={json:()=>payload};e.waitUntil=p=>{pending=p};
          self.dispatchEvent(e);await pending;
        }
        self.clients.openWindow=async url=>{target=url};
        const e=new Event('notificationclick');
        e.notification={data:shown.data,close(){}};e.waitUntil=p=>{pending=p};
        self.dispatchEvent(e);await pending;
        return {shown,target};
      });
      assert.match(guest.shown.title,/truong · Tác vụ #0 · Gặp lỗi \(mã 2\)/);
      assert.match(guest.shown.body,/Thư mục: Dự án\/Si\/PBE\n\d{2}:\d{2} · \d{2}\/\d{2}\/\d{4}/);
      assert.equal(new URL(guest.target).search,'?muc=notifications&host=truong');
      await context.route('**/api/central-control',route=>route.fulfill({status:401,headers:{'Access-Control-Allow-Origin':base}}));
      const inboxPage=await context.newPage();await inboxPage.goto(guest.target);
      const guestCard=inboxPage.locator('.notice-card');
      await guestCard.waitFor();
      assert.equal(await guestCard.count(),1);
      assert.match(await guestCard.innerText(),/Dự án\/Si\/PBE/);
      assert.equal(await guestCard.locator('time').getAttribute('datetime'),'2026-01-02T12:00:00.000Z');
      await guestCard.getByRole('button',{name:'Đánh dấu đã đọc'}).click();
      await guestCard.locator('[data-status="read"]').waitFor();
      await inboxPage.reload();await inboxPage.locator('.notice-card .notice-source').waitFor();
      assert.match(await guestCard.innerText(),/Đã đọc/);


    } finally {await pushDevice.context.close();}
    await a.page.evaluate(()=>{clearInterval(timer);return refresh()});
    await b.page.goto(base+'/?may=truong');
    await b.page.waitForURL('https://trgpc.tail9fca90.ts.net/');
    assert.equal(await b.page.locator('#sidebar').count(),0);
    await b.page.goto(base);
    await b.page.locator('#overview:visible').waitFor();
    // Hold one machine's response open and advance two refreshes of the healthy peer.
    let releasePC,enteredPC;
    const waiting=new Promise(resolve=>{releasePC=resolve});
    const entered=new Promise(resolve=>{enteredPC=resolve});
    let pcAttempts=0;
    const slowRoute='https://pc.tail9fca90.ts.net/api/central-detail';
    await a.context.route(slowRoute,async route=>{pcAttempts++;enteredPC();await waiting;await route.fallback()});
    try {
      await a.page.evaluate(()=>{window.slowRefresh=refresh()});
      await entered;
      await a.page.waitForFunction(()=>!pendingPolls.has('truong'));
      const hpResponse=a.page.waitForResponse(r=>r.url()==='https://trgpc.tail9fca90.ts.net/api/central-detail');
      await a.page.evaluate(()=>{void refresh()});
      await hpResponse;
      assert.equal(pcAttempts,1);
    } finally {releasePC();await a.page.evaluate(()=>window.slowRefresh);await a.context.unroute(slowRoute);}
    // A delayed notification and a partial telemetry sample must not blank the job or replace its nodes.
    const hpCard=a.page.locator('#machines [data-machine="truong"]');
    const savedSample=structuredClone(dataByHost.truong);
    await a.page.evaluate(async()=>{await refresh();await refresh()});
    await hpCard.evaluate(card=>{
      const selectors=['[data-metric="ram"] .metric-detail','[data-metric="disk"] .metric-detail','.running .job-name','.time','.host-title','.gauge-face'];
      window.watchNodes=selectors.map(selector=>card.querySelector(selector));
      if(window.watchNodes.some(node=>!node))throw Error('Missing initial telemetry');
      card.querySelector('.host-title').focus();
    });
    dataByHost.truong.ram.used=101;
    dataByHost.truong.disk.available_bytes=512*1024**3;
    dataByHost.truong.jobs[0].elapsed=7201;
    const noticeRoute='https://trgpc.tail9fca90.ts.net/api/central-control';
    let releaseNotice,noticeEntered;
    const waitingNotice=new Promise(resolve=>{releaseNotice=resolve});
    const noticeStarted=new Promise(resolve=>{noticeEntered=resolve});
    await a.context.route(noticeRoute,async route=>{noticeEntered();await waitingNotice;await route.fallback()});
    try {
      await a.page.evaluate(()=>{window.reading=refresh()});await noticeStarted;
      await a.page.waitForFunction(()=>document.querySelector('#machines [data-machine="truong"] .time')?.textContent.includes('02:00:01'));
      assert.match(await hpCard.locator('[data-metric="ram"] .metric-detail').innerText(),/101 \/ 256 GiB/);
      assert.match(await hpCard.locator('.time').innerText(),/02:00:01/);
      dataByHost.truong.jobs[0].elapsed=7202;
      await a.page.evaluate(()=>{void refresh()});
      await a.page.waitForFunction(()=>document.querySelector('#machines [data-machine="truong"] .time').textContent.includes('02:00:02'));
    } finally {releaseNotice();await a.page.evaluate(()=>window.reading);await a.context.unroute(noticeRoute)}
    const hpDetail='https://trgpc.tail9fca90.ts.net/api/central-detail';
    const hpSummary='https://trgpc.tail9fca90.ts.net/api/central-summary';
    let runningCount=1;
    await a.context.route(hpDetail,route=>route.abort('failed'));
    await a.context.route(hpSummary,route=>route.fulfill({headers:{'Access-Control-Allow-Origin':base},json:{cpu:42,counts:{running:runningCount,queued:0}}}));
    try {
      await a.page.evaluate(()=>refresh());
      assert.match(await hpCard.locator('.running .last-job').innerText(),/Ghi nhận gần nhất/);
      assert.match(await hpCard.locator('.running .job-name').innerText(),/simulation\/test/);
      assert.match(await hpCard.locator('[data-metric="disk"] .metric-detail').innerText(),/1\.536 \/ 2\.048 GiB/);
      assert.match(await hpCard.locator('.time').innerText(),/02:00:02/);
      assert.equal(await hpCard.locator('[data-metric="cpu"] .metric-reading').innerText(),'42%');
      assert(await a.page.evaluate(()=>watchNodes.every(node=>node.isConnected) && document.activeElement===document.querySelector('[data-machine=truong] .host-title')));
      assert.equal(await a.page.evaluate(()=>state.truong.detail),null);
      runningCount=0;
      await a.page.evaluate(()=>refresh());
      assert.equal(await hpCard.locator('.running .job-count').innerText(),'0');
      assert.equal(await hpCard.locator('.running .job-name').count(),0);
      assert.equal(await hpCard.locator('.time').count(),0);
    } finally {
      await a.context.unroute(hpSummary);await a.context.unroute(hpDetail);
      dataByHost.truong=savedSample;await a.page.evaluate(()=>refresh());
    }
    assert.equal(await hpCard.locator('.running .job-count').innerText(),'1');
    assert.equal(await hpCard.locator('.queued .job-count').innerText(),'3');
    assert.match(await hpCard.locator('.queued .job-name').innerText(),/queue one/);
    await hpCard.locator('[data-job-list="queued"]').click();
    assert.equal(await a.page.locator('#work-hosts [aria-selected="true"]').getAttribute('data-work-host'),'truong');
    assert.equal(await a.page.locator('#jobtable tbody tr').count(),4); // Three waiting and one held.
    assert.equal(await a.page.locator('#jobtable [data-host="pc"]').count(),0);
    await a.page.evaluate(()=>select('overview'));
    for(const [id,name] of [['pc','PC'],['truong','truong']]){
      const runningLink = a.page.locator('[data-machine="'+id+'"] .running a.job-heading');
      assert.equal(await runningLink.getAttribute('href'),'https://'+id+'.tail9fca90.ts.net/');
      await runningLink.click();
      assert.equal(a.page.url(),'https://'+id+'.tail9fca90.ts.net/');
      await a.page.goBack();await a.page.locator('#overview:visible').waitFor();
      await a.page.locator('#machines').getByRole('link',{name:'Mở ứng dụng '+name}).click();
      assert.equal(a.page.url(),'https://'+id+'.tail9fca90.ts.net/');
      assert.equal(await a.page.locator('#sidebar').count(),0);
      await a.page.locator('#native-test').click();
      await a.page.goBack();await a.page.locator('#overview:visible').waitFor();
    }
    await a.page.evaluate(async()=>{clearInterval(timer);await refresh();await refresh()});
    assert.equal(await a.page.locator('#machines .instrument-grid').count(),2);
    assert.equal(await a.page.locator('#machines .metric-dial').count(),8);
    const telemetry=await a.page.evaluate(()=>DFTTelemetry.read(state.pc.data));
    assert.equal(telemetry.disk.percent,62.5);assert.equal(telemetry.temperature.value,68.5);
    assert.equal(telemetry.disk.availablePercent,37.5);
    assert.equal(await a.page.locator('#machines .metric-dial').first().locator('.scale-labels text').count(),5);
    assert.deepEqual(await a.page.locator('#machines .machine').first().locator('[data-metric="temperature"] .scale-labels text').allTextContents(),['0','25','50','75','100']);
    const missingSpace=await a.page.evaluate(()=>DFTTelemetry.read({disk:{total_bytes:100,free_bytes:40}}).disk.availablePercent);
    assert.equal(missingSpace,null);
    await a.page.locator('#machines [data-metric="disk"]').first().click();
    assert.equal(await a.page.locator('#action-dialog').evaluate(el=>el.open),false);
    assert.equal(await a.page.locator('.metric-dial:is(button,a,[tabindex],[title],[role="button"])').count(),0);
    assert.equal(telemetry.ram.percent,37.5);assert.equal(telemetry.cores,96);
    const invalid=await a.page.evaluate(()=>DFTTelemetry.read({cpu:150,threads:0,ram:{used:8,total:4},disk:{total_bytes:0,available_bytes:0},cpu_temperature:{celsius:null}}));
    assert.equal(invalid.cpu,null);assert.equal(invalid.disk.percent,null);assert.equal(invalid.ram.percent,null);assert.equal(invalid.temperature.value,null);
    for(const width of [1440,1366,1024,768,390,320]){
      await a.page.setViewportSize({width,height:width>860?900:844});await a.page.waitForTimeout(300);
      for(const tab of ['overview','tasks','queue','history','notifications','settings']){
        await a.page.evaluate(tab=>select(tab),tab);
        assert(await a.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Overflow ${width} ${tab}`);
      }
    }
    await a.page.setViewportSize({width:1440,height:900});await a.page.evaluate(()=>select('overview'));await a.page.waitForTimeout(300);
    await a.page.screenshot({path:path.join(root,'.preview','instruments-1440.png')});
    await a.page.setViewportSize({width:390,height:844});await a.page.waitForTimeout(300);
    await a.page.screenshot({path:path.join(root,'.preview','instruments-390.png'),fullPage:true});
    await a.page.evaluate(()=>{
      const luminance = rgb => {
        const [r,g,b]=rgb.map(x=>{const c=x/255;return c<=0.04045?c/12.92:((c+.055)/1.055)**2.4;});
        return .2126*r+.7152*g+.0722*b;
      };
      for(const el of document.querySelectorAll('.job-tile :is(.job-label,.time,.job-name,.job-count)')) {
        const style=getComputedStyle(el), light=el.matches('.job-count') ? style.backgroundColor.match(/[0-9]+/g).map(Number) : [212,239,251];
        const dark=style.color.match(/[0-9]+/g).map(Number);
        if ((luminance(light)+.05)/(luminance(dark)+.05)<4.5) throw Error('Low job text contrast: '+el.className);
      }
    });
    // Check the three requested Desktop resolutions, each scope and every page.
    for(const [width,height] of [[1366,768],[1920,1080],[2560,1440]]){
      await a.page.setViewportSize({width,height});await a.page.waitForTimeout(300);
      for(const section of ['overview','tasks','queue','history','mpi','notifications','settings']){
        await a.page.evaluate(section=>select(section),section);
        assert(await a.page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth),'Root scroll '+width+'x'+height+' '+section);
        const clipped=await a.page.evaluate(()=>[...document.querySelectorAll('header button,header .brand-title,header .header-meta,header .header-slogan')].some(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left<0||r.right>innerWidth||r.bottom>document.querySelector('header').getBoundingClientRect().bottom)}));
        assert.equal(clipped,false,'Header overflow');
      }
      await a.page.evaluate(()=>select('overview'));await a.page.waitForTimeout(300);
      const overview = await a.page.evaluate(() => {
        const grid = document.querySelector('#machines').getBoundingClientRect();
        const cards = [...document.querySelectorAll('#machines .machine')];
        return {
          visible: cards.every(card => card.getBoundingClientRect().bottom <= grid.bottom + 1),
          label: parseFloat(getComputedStyle(document.querySelector('.metric-label')).fontSize),
          reading: parseFloat(getComputedStyle(document.querySelector('.metric-reading')).fontSize)
        };
      });
      assert(overview.visible && overview.label >= 16 && overview.reading === 22, `Overview readability at ${width}: ${JSON.stringify(overview)}`);
      await checkOverview(a.page);
      await a.page.screenshot({path:path.join(root,'.preview','console-'+width+'x'+height+'.png')});
    }
    // Exercise the offline PC and the loaded HP card at the screenshot's dimensions and display scaling.
    offlineHost='pc';
    const previousHP=dataByHost.truong;
    dataByHost.truong={...structuredClone(snapshot),cpu:97.8,threads:72,cpu_model:'Intel Xeon',ram:{used:7.8,total:62.8},disk:{total_bytes:Math.round(914.8*1024**3),available_bytes:36*1024**3},cpu_temperature:{celsius:91,source:'Package id 1'}};
    dataByHost.truong.jobs=dataByHost.truong.jobs.filter(job=>job.state==='running');
    dataByHost.truong.mpi[0].ranks=68;
    dataByHost.truong.jobs[0].directory='/home/user/test/InSeCl (copy)/PBE/0.0 percent';
    dataByHost.truong.jobs[0].command='mpirun --use-hwthread-cpus -np 68 pw.x';
    for(const scale of [1,1.1,1.25,1.375,1.5]){
      const viewport={width:Math.round(1902/scale),height:Math.round(866/scale)};
      const screen=await device(false,{viewport,deviceScaleFactor:scale});
      await screen.page.evaluate(async()=>{clearInterval(timer);await refresh()});
      assert.match(await screen.page.locator('#machines .machine').first().innerText(),/Chưa nhận được số liệu/);
      const hp=screen.page.locator('#machines .machine').last();
      assert.deepEqual(await hp.locator('.metric-reading').allTextContents(),['98%','12%','91°C','4%']);
      assert.equal(await hp.locator('.gauge-needle').count(),4);
      assert.equal(await screen.page.locator('#machines .machine').first().locator('.gauge-needle').count(),0);
      assert.equal(await screen.page.locator('[data-machine="pc"] .metric-dial').count(),0);
      assert.equal(await screen.page.locator('[data-machine="pc"] .job-count').count(),0);
      await checkOverview(screen.page);
      if(scale===1 || scale===1.1 || scale===1.375) await screen.page.screenshot({path:path.join(root,'.preview','reference-'+scale+'.png')});
      if(scale===1) {
        assert.equal(await screen.page.locator('[data-connection],#connections,#interval,#refresh').count(),0);
        const retry=screen.page.waitForRequest(r=>r.url()==='https://pc.tail9fca90.ts.net/api/central-summary');
        await screen.page.evaluate(()=>{localStorage.setItem('ui:interval','0');schedule()});
        await retry;
        await screen.page.waitForFunction(()=>!busy);
        assert(await screen.page.locator('#overview').isVisible());
        await hp.locator('.instrument-grid').screenshot({path:path.join(root,'.preview','dong-ho-truong.png')});
      }
      await screen.context.close();
    }
    offlineHost=null;dataByHost.truong=previousHP;
    const wrongFonts=await a.page.evaluate(()=>[...document.querySelectorAll('body *')].filter(el=>!getComputedStyle(el).fontFamily.startsWith('Arial')).map(el=>el.tagName));
    assert.deepEqual(wrongFonts,[],'Mixed fonts');
    // Long lists scroll inside their own table area.
    const oldJobs=dataByHost.pc.jobs;
    dataByHost.pc.jobs=[...oldJobs,...Array.from({length:120},(_,i)=>({id:1000+i,state:'finished',command:'long DFT task '+i,directory:'/home/user/project/'+('directory/').repeat(20),elapsed:8000,code:0}))];
    await a.page.evaluate(async()=>{await refresh();select('history');chooseWorkHost('pc')});
    const list=await a.page.locator('#jobtable').evaluate(e=>({scroll:e.scrollHeight,height:e.clientHeight}));assert(list.scroll>list.height);
    assert(await a.page.evaluate(()=>document.documentElement.scrollHeight===innerHeight));
    await a.page.setViewportSize({width:1366,height:768});await a.page.waitForTimeout(300);await a.page.screenshot({path:path.join(root,'.preview','console-host-pc-1366x768.png')});
    await a.page.locator('#jobtable').evaluate(e=>e.scrollTop=e.scrollHeight);assert(await a.page.locator('#jobtable').evaluate(e=>e.scrollTop>0));
    dataByHost.pc.jobs=oldJobs;
    // Use identical job IDs on both machines to prove command routing is by host.
    await a.page.evaluate(async()=>{await refresh();select('tasks')});
    await a.page.getByRole('tab',{name:'truong'}).click();
    assert.equal(await a.page.getByRole('tab',{name:'truong'}).getAttribute('aria-selected'),'true');
    assert.equal(await a.page.locator('#jobtable [data-host="pc"]').count(),0);
    const beforeGuard=requests.filter(r=>r.body?.action==='cancel').length;
    await a.page.evaluate(()=>jobAction({dataset:{host:'pc',id:'99',action:'cancel'}}));
    assert.equal(requests.filter(r=>r.body?.action==='cancel').length,beforeGuard);
    await a.page.locator('[data-id="1"][data-action="hold"]').click();await a.page.locator('#dialog-cancel').click();assert.equal(dataByHost.truong.jobs.find(j=>j.id===1).state,'queued');
    async function action(selector,{prompt}={}){
      const response=a.page.waitForResponse(r=>r.url().endsWith('/api/central-control')&&r.request().postDataJSON()?.action&&r.request().postDataJSON().action!=='push/status');
      const target=a.page.locator(selector).first();
      assert(await target.isVisible(),'Job actions must be visible directly');
      await target.click();
      if(prompt){await a.page.locator('#dialog-input').fill(prompt);await a.page.locator('#dialog-confirm').click()}
      await a.page.locator('#action-dialog').waitFor({state:'visible'});await a.page.locator('#dialog-confirm').click();
      await response;
      await a.page.waitForFunction(()=>!operating&&!busy);await a.page.waitForTimeout(50);
    }
    await action('[data-id="1"][data-action="hold"]');assert.equal(dataByHost.truong.jobs.find(j=>j.id===1).state,'held');assert.equal(dataByHost.pc.jobs.find(j=>j.id===1).state,'queued');
    await b.page.evaluate(async()=>{select('tasks');chooseWorkHost('');await refresh();});
    assert.equal(await b.page.locator('tr:has([data-host="truong"][data-id="1"]) [data-status="held"]').count(),1);
    assert.equal(await b.page.locator('tr:has([data-host="pc"][data-id="1"]) [data-status="queued"]').count(),1);
    await b.page.screenshot({path:path.join(root,'.preview','system-tasks-26-14.png')});
    await b.page.evaluate(()=>select('overview'));

    await a.page.getByRole('tab',{name:'Toàn hệ thống'}).click();
    await action('[data-host="truong"][data-id="1"][data-action="resume"]');
    await a.page.getByRole('tab',{name:'truong'}).click();
    await a.page.evaluate(()=>select('queue'));
    await action('[data-id="2"][data-action="up"]');assert.equal(dataByHost.truong.jobs.filter(j=>j.state==='queued')[0].id,2);
    await action('[data-id="2"][data-action="down"]');
    await action('[data-id="1"][data-action="swap"]',{prompt:'3'});
    await a.page.evaluate(()=>select('history'));await action('[data-id="101"][data-action="rerun"]');assert.equal(dataByHost.truong.jobs.find(j=>j.id===101).state,'queued');
    await a.page.evaluate(()=>select('mpi'));assert((await a.page.locator('#mpi-table').innerText()).includes('24'));await action('#mpi-table [data-host="truong"][data-action="cancel"]');assert(!dataByHost.truong.jobs.some(j=>j.id===99));assert(dataByHost.pc.jobs.some(j=>j.id===99));
    await a.page.evaluate(()=>select('queue'));
    const rebootCount=requests.filter(r=>r.url.endsWith('/api/central-reboot')).length;
    await a.page.locator('[data-reboot-host="truong"]').click();
    assert.match(await a.page.locator('#dialog-message').innerText(),/truong.*15 giây/);
    await a.page.locator('#dialog-cancel').click();
    assert.equal(requests.filter(r=>r.url.endsWith('/api/central-reboot')).length,rebootCount);
    await a.page.locator('[data-reboot-host="truong"]').click();
    await a.page.locator('#dialog-confirm').click();
    await a.page.waitForFunction(()=>!operating && document.querySelector('#work-result').textContent.includes('#900'));
    assert.equal(requests.filter(r=>r.url.endsWith('/api/central-reboot')).at(-1).body.action,'enqueue');
    assert.equal(requests.filter(r=>r.url.endsWith('/api/central-reboot')).at(-1).url.startsWith('https://trgpc.'),true);
    await action('[data-id="101"][data-action="cancel"]');
    // History deletion is confirmed against a snapshot of finished jobs on just the active machine.
    dataByHost.truong.jobs.push({id:201,state:'finished',code:0,command:'completed'}, {id:202,state:'finished',code:1,command:'error'});
    const keepHP=structuredClone(dataByHost.truong.jobs.filter(j=>j.state!=='finished')), keepPC=structuredClone(dataByHost.pc.jobs);
    await a.page.evaluate(()=>refresh());
    for(const view of ['tasks','queue','mpi','history']){
      await a.page.evaluate(view=>select(view),view);
      assert.equal(await a.page.getByRole('tab',{name:'truong'}).getAttribute('aria-selected'),'true');
      assert(await a.page.locator('#clear-history').isEnabled());
      assert.equal(await a.page.locator('#work [data-host="pc"]').count(),0);
    }
    await a.page.getByRole('tab',{name:'truong'}).press('ArrowLeft');
    assert.equal(await a.page.getByRole('tab',{name:'PC'}).getAttribute('aria-selected'),'true');
    await a.page.getByRole('tab',{name:'PC'}).press('ArrowRight');
    await a.page.locator('#clear-history').click();
    assert.match(await a.page.locator('#dialog-message').innerText(),/2 .*truong/);
    await a.page.locator('#dialog-cancel').click();
    assert.equal(dataByHost.truong.jobs.filter(j=>j.state==='finished').length,2);
    await a.page.locator('#clear-history').click();
    dataByHost.truong.jobs.push({id:203,state:'finished',code:0,command:'newly finished'});
    await a.page.locator('#dialog-confirm').click();
    await a.page.waitForFunction(()=>!operating && document.querySelector('#jobtable').textContent.includes('newly finished') && !document.querySelector('[data-id="201"]'));
    assert.deepEqual(dataByHost.truong.jobs.filter(j=>j.state==='finished').map(j=>j.id),[203]);
    assert.deepEqual(dataByHost.truong.jobs.filter(j=>j.state!=='finished'),keepHP);
    assert.deepEqual(dataByHost.pc.jobs,keepPC);
    await a.page.screenshot({path:path.join(root,'.preview','history-tabs.png')});
    // A rejected record ends the batch; do not retry an ambiguous mutation or process later records.
    dataByHost.truong.jobs.push({id:204,state:'finished',code:0,command:'changed'}, {id:205,state:'finished',code:0,command:'remaining'});
    await a.page.evaluate(()=>refresh());
    const controlRoute='https://trgpc.tail9fca90.ts.net/api/central-control';
    let rejected=0;
    await a.context.route(controlRoute,route=>{
      const payload=route.request().postDataJSON();
      if (payload?.action!=='cancel' || String(payload.body.id)!=='204') return route.fallback();
      rejected++;
      return route.fulfill({status:409,headers:{'Access-Control-Allow-Origin':base},json:{error:'Trạng thái đã thay đổi'}});
    });
    try {
      await a.page.locator('#clear-history').click();await a.page.locator('#dialog-confirm').click();
      await a.page.waitForFunction(()=>document.querySelector('#dialog-title').textContent==='Chưa xóa hết lịch sử');
      assert.match(await a.page.locator('#dialog-message').innerText(),/1\/3/);
      await a.page.locator('#dialog-confirm').click();
      assert.equal(rejected,1);
      assert.deepEqual(dataByHost.truong.jobs.filter(j=>j.state==='finished').map(j=>j.id),[204,205]);
      assert.deepEqual(dataByHost.pc.jobs,keepPC);
    } finally {await a.context.unroute(controlRoute);}

    await a.page.evaluate(()=>{
      window.badgeCalls=[];
      navigator.setAppBadge=async count=>{badgeCalls.push(['set',count])};
      navigator.clearAppBadge=async()=>{badgeCalls.push(['clear'])};
      badgeTarget=null;badgeApplied=null;render();
    });
    await a.page.waitForFunction(()=>badgeCalls.some(call=>call[0]==='set'&&call[1]===2));
    await a.page.evaluate(()=>select('notifications'));const readResponse=a.page.waitForResponse(r=>r.request().postDataJSON()?.action==='push/read');await a.page.locator('[data-host="truong"][data-history="1"][data-push="read"]').click();await readResponse;await a.page.waitForFunction(()=>!operating&&!busy);assert.equal(notices.truong.count,0);assert.equal(notices.pc.count,1);
    await a.page.waitForFunction(()=>badgeCalls.some(call=>call[0]==='set'&&call[1]===1));
    await action('[data-host="truong"][data-push="clear"]');assert.equal(notices.truong.history.length,0);
    await action('[data-host="pc"][data-push="clear"]');assert.equal(notices.pc.history.length,0);
    await a.page.waitForFunction(()=>badgeCalls.at(-1)?.[0]==='clear');
    // The shared menu stays on Pages. Machine links leave the Console entirely.
    assert.equal(await a.page.locator('iframe:not(#qe-viewer)').count(),0);
    assert.equal(await a.page.locator('#nav [data-tab="native"]').count(),0);
    offlineHost='truong';await a.page.evaluate(()=>{select('overview');return refresh()});
    assert.match(await a.page.locator('#machines [data-machine="truong"] .pill').innerText(),/Chưa nhận được số liệu/);
    assert.match(await a.page.locator('#machines [data-machine="pc"] .pill').innerText(),/Trực tuyến/);
    assert.equal(await a.page.locator('#connection-status').isVisible(),false);
    assert.doesNotMatch(await a.page.locator('#overview').innerText(),/máy có số liệu/i);
    offlineHost=null;await a.page.evaluate(()=>refresh());
    const controls=requests.filter(r=>r.body?.action&&!r.body.action.startsWith('push/'));
    assert(controls.length>=8);assert(controls.every(r=>new URL(r.url).hostname==='trgpc.tail9fca90.ts.net'));
    await a.page.evaluate(()=>select('overview'));await a.page.setViewportSize({width:390,height:844});await a.page.waitForTimeout(300);
    await a.page.locator('#menu-toggle').click();await a.page.locator('#nav [data-tab="settings"]').click();
    assert.equal(await a.page.evaluate(()=>document.body.classList.contains('menu-open')),false);
    await a.page.evaluate(()=>select('settings'));await a.page.locator('#art-toggle').click();
    await a.page.waitForTimeout(500);await a.page.evaluate(()=>DFTSync.sync());
    await b.page.evaluate(()=>DFTSync.sync());
    assert.equal(await a.page.evaluate(()=>document.body.classList.contains('art-off')),await b.page.evaluate(()=>document.body.classList.contains('art-off')));
    // Offline change is retained, then merged into the shared record on reconnect.
    disconnected=true;
    await a.page.evaluate(()=>{setRail(true);return DFTSync.sync()});
    assert.equal(await a.page.evaluate(()=>store.get('ui:shared-preferences').pending.railCollapsed),true);
    disconnected=false;await a.page.evaluate(()=>DFTSync.sync());await b.page.evaluate(()=>DFTSync.sync());
    assert.equal(await b.page.evaluate(()=>document.body.classList.contains('rail-collapsed')),true);
    assert.equal(await a.page.evaluate(()=>Object.keys(store.get('ui:shared-preferences').pending).length),0);
    dataByHost.hpc=structuredClone(snapshot);notices.hpc={count:0,history:[]};
    const future=await device(true);
    assert.equal(await future.page.locator('[data-work-host]').count(),4);
    assert.equal(await future.page.locator('#machines').getByRole('link',{name:'Mở ứng dụng HPC mới'}).count(),1);
    assert.equal(await future.page.locator('#machines .machine').count(),3);
    await future.page.locator('[data-machine="hpc"] .host-title').click();assert.equal(future.page.url(),'https://hpc.tail9fca90.ts.net/');await future.context.close();
    unauthorized=true;
    await a.page.evaluate(()=>{select('settings');return refresh()});
    await a.page.evaluate(()=>select('tasks'));
    await a.page.getByRole('tab',{name:'truong'}).click();
    const handoff=a.page.locator('#workhint a');
    assert.equal(await handoff.getAttribute('href'),'https://trgpc.tail9fca90.ts.net/');
    await handoff.click();
    assert.equal(a.page.url(),'https://trgpc.tail9fca90.ts.net/');
    await a.page.locator('#native-test').click();
    await a.page.goBack();await a.page.locator('#work:visible').waitFor();
    assert(!((await a.page.locator('body').innerText()).includes('API cần quyền')));
    await a.page.evaluate(()=>{clearInterval(timer);return refresh()});
    unauthorized=false;await a.page.evaluate(()=>refresh());
    assert(await a.page.locator('#jobtable [data-action="cancel"]').count()>0);
    await a.page.evaluate(()=>select('settings'));
    await a.page.evaluate(()=>{installPrompt=null});
    await a.page.locator('#settings [data-install-console]').click();
    await a.page.waitForFunction(()=>document.querySelector('#action-dialog').open);
    await a.page.locator('#dialog-confirm').click();
    await a.page.evaluate(()=>{
      const event=new Event('beforeinstallprompt',{cancelable:true});
      event.prompt=async()=>{window.installInvoked=true};
      event.userChoice=Promise.resolve({outcome:'accepted'});
      dispatchEvent(event);
    });
    await a.page.locator('#settings [data-install-console]').click();
    assert(await a.page.evaluate(()=>window.installInvoked));
    const manifest=await a.page.evaluate(async()=> (await fetch(document.querySelector('link[rel=manifest]').href)).json());
    assert.equal(manifest.display,'standalone');
    assert(manifest.icons.some(i=>i.sizes==='512x512') && manifest.icons.some(i=>i.sizes==='192x192'));
    assert.deepEqual(manifest.shortcuts.map(s=>new URL(s.url,base).searchParams.get('may')),['pc','truong']);
    assert.equal(await a.page.locator('input[type="password"]').count(),0);
    assert(requests.slice(desktopStart).every(r=>!r.headers.authorization),'Token leaked into automatic requests');
    assert.equal(errors.length,0,errors.join('\n'));
    // The installed worker contains one complete release, with no machine APIs.
    const cached=await b.page.evaluate(async()=>{
      await navigator.serviceWorker.ready;
      const cache=await caches.open('dft-central-v26.86');return (await cache.keys()).map(r=>r.url);
    });
    assert(cached.some(url=>url.endsWith('telemetry.js?v=26.86')));
    assert(!cached.some(url=>url.includes('/api/')));
    await b.page.evaluate(()=>store.set('browser-session:'+hosts[1].url,{approved:true,credential:'dftb1.'+'Q'.repeat(43)}));
    release='26.86.1';
    await b.page.evaluate(async()=>{const registration=await navigator.serviceWorker.getRegistration();await registration.update()});
    await b.page.waitForFunction(()=>document.querySelector('.version')?.textContent.includes('26.86.1'));
    assert.equal(await b.page.evaluate(()=>DFTBrowser.credential(hosts[1])),'dftb1.'+'Q'.repeat(43));
    await b.context.setOffline(true);await b.page.reload();
    assert.equal(await b.page.locator('.metric-dial').count(),8);
    assert((await b.page.locator('.version').innerText()).includes('26.86.1'));
    await b.context.setOffline(false);
    console.log('PASS: host command routing, MPI, queue controls, notifications, native UI, offline isolation; 1366x768/1920x1080/2560x1440, internal scrolling, Arial/header; real-value gauges, unknown sensors, 6 widths/all tabs, token-free requests, 2-device settings, offline retry, honest auth failure, release auto-update and offline reload.');
  } finally {await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
