const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const root = path.resolve(__dirname, '..');
const staticFiles = ['index.html','styles.css','hosts.js','app.js','telemetry.js','device-sync.js','updates.js','sw.js','manifest.webmanifest','icon.svg','icon-180.png','icon-192.png','icon-512.png','banner.webp','waves.webp','pc.webp','truong.webp'];
let release = '26.4';
const server = http.createServer((req,res) => {
  const file = new URL(req.url,'http://local').pathname.slice(1) || 'index.html';
  if (!staticFiles.includes(file)) {res.writeHead(404);res.end();return;}
  const type = {'.html':'text/html','.css':'text/css','.js':'application/javascript','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png'};
  res.setHeader('Content-Type', type[path.extname(file)] || 'application/json');
  const contents=fs.readFileSync(path.join(root,file));
  res.end(['index.html','sw.js'].includes(file)?contents.toString().replaceAll('26.4',release):contents);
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
  async function device(extra=false, options={}){
    const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'allow',...options});
    await context.route('https://*.tail9fca90.ts.net/**',async route=>{
      const request=route.request();requests.push({url:request.url(),headers:request.headers(),body:request.postDataJSON()});const host=new URL(request.url()).hostname.split('.')[0];
      if(disconnected||host===offlineHost)return route.abort('failed');
      const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
      if(unauthorized && new URL(request.url()).pathname.startsWith('/api/'))return route.fulfill({status:401,headers,body:JSON.stringify({error:'Unauthorized'})});
      if(new URL(request.url()).pathname==='/')return route.fulfill({status:200,headers:{...headers,'Content-Type':'text/html; charset=utf-8'},body:`<html lang="vi"><style>body{font-family:Arial}</style><button id="native-test" onclick="this.textContent='Đã chạy trên máy chủ'">Chức năng gốc ${host}</button></html>`});
      let data;
      if(request.url().endsWith('/api/central-preferences')){
        const body=request.postDataJSON();
        if(body){preferences={...preferences,...body.patch};revision++}
        data={revision,preferences};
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
          if(action==='swap'){const other=jobs.find(j=>j.id===body.other),a=jobs.indexOf(job),b=jobs.indexOf(other);[jobs[a],jobs[b]]=[jobs[b],jobs[a]]}
        }
        data=action.startsWith('push/')?notices[host]:{ok:true};
      } else data=dataByHost[host];
      await route.fulfill({status:200,headers,body:JSON.stringify(data)});
    });
    if(extra)await context.addInitScript(()=>{globalThis.DFTHosts=[{id:'pc',name:'PC',url:'https://pc.tail9fca90.ts.net'},{id:'truong',name:'HP Z840',url:'https://truong.tail9fca90.ts.net'},{id:'hpc',name:'HPC mới',url:'https://hpc.tail9fca90.ts.net'}]});
    const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    await page.goto(base);await page.waitForFunction(()=>[...document.querySelectorAll('#machines .pill')].some(el=>el.textContent.includes('Trực tuyến')) && !busy);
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
      if (document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth) issues.push('Page overflow');
      for (const el of document.querySelectorAll('#totals .stat,.quick,#quick button,#machines .machine-foot,#machines .metric-dial')) {
        if (!visible(el)) issues.push('Outside viewport: '+el.className);
      }
      for (const card of cards) {
        const metrics = [...card.querySelectorAll('.metric-dial')];
        if (!metrics.every(el => el.getBoundingClientRect().top === metrics[0].getBoundingClientRect().top)) issues.push('Gauges wrap');
        for (const metric of metrics) {
          const reading = metric.querySelector('.metric-reading');
          const label = metric.querySelector('.metric-label');
          if (parseFloat(getComputedStyle(reading).fontSize) < 28 || parseFloat(getComputedStyle(label).fontSize) < 16) issues.push('Small text');
          const range = document.createRange();
          range.selectNodeContents(reading);
          const textBox = range.getBoundingClientRect();
          const gauge = metric.querySelector('.gauge-face').getBoundingClientRect();
          const tile = metric.getBoundingClientRect();
          if (gauge.width < 80 || textBox.left < tile.left || textBox.right > tile.right || textBox.bottom > gauge.top + 1) issues.push('Gauge does not fit');
          if (metric.getBoundingClientRect().bottom > card.querySelector('.trend-row').getBoundingClientRect().top + 1) issues.push('Trend overlap');
        }
        if (card.getBoundingClientRect().bottom > document.querySelector('.quick').getBoundingClientRect().top + 1) issues.push('Shortcut overlap');
      }
      return issues;
    });
    assert.deepEqual(issues,[],JSON.stringify(page.viewportSize()));
  }
  try {
    const a=await device(),b=await device();
    await a.page.evaluate(()=>{clearInterval(timer);return refresh()});
    await b.page.goto(base+'/?may=truong');
    await b.page.locator('#work:visible').waitFor();
    assert.equal(await b.page.locator('#machinefilter').inputValue(),'truong');
    await b.page.locator('[data-scope="all"]').click();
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
      const hpResponse=a.page.waitForResponse(r=>r.url()==='https://truong.tail9fca90.ts.net/api/central-detail');
      await a.page.evaluate(()=>{void refresh()});
      await hpResponse;
      assert.equal(pcAttempts,1);
    } finally {releasePC();await a.page.evaluate(()=>window.slowRefresh);await a.context.unroute(slowRoute);}
    for(const [id,name] of [['pc','PC'],['truong','HP Z840']]){
      const card=a.page.locator('#machines .machine').filter({has:a.page.getByRole('heading',{name:new RegExp(name)})});
      await card.locator('[data-app-host]').click();
      assert.equal(new URL(a.page.url()).origin,base);
      assert.equal(new URL(a.page.url()).searchParams.get('may'),id);
      assert.equal(await a.page.locator('#machinefilter').inputValue(),id);
      await a.page.reload();
      await a.page.locator('#work:visible').waitFor();
      assert.equal(await a.page.locator('#machinefilter').inputValue(),id);
      await a.page.goBack();
      await a.page.locator('#overview:visible').waitFor();
      await a.page.getByRole('button',{name:'Xem chi tiết '+name}).click();
      assert.match(await a.page.locator('#heading').innerText(),new RegExp(name));
      assert.equal(await a.page.locator('#host-web-action a').getAttribute('href'),'https://'+id+'.tail9fca90.ts.net/');
      await a.page.locator('#host-web-action a').click();
      await a.page.goBack();
      await a.page.locator('#detail:visible').waitFor();
      await a.page.locator('#detail [data-tab="queue"]').click();
      assert.equal(await a.page.locator('#machinefilter').inputValue(),id);
      await a.page.locator('[data-scope="all"]').click();
    }
    await a.page.evaluate(async()=>{clearInterval(timer);await refresh();await refresh()});
    assert.equal(await a.page.locator('#machines .instrument-grid').count(),2);
    assert.equal(await a.page.locator('#machines .metric-dial').count(),8);
    const telemetry=await a.page.evaluate(()=>DFTTelemetry.read(state.pc.data));
    assert.equal(telemetry.disk.percent,62.5);assert.equal(telemetry.temperature.value,68.5);
    assert.equal(telemetry.disk.availablePercent,37.5);
    assert.equal(await a.page.locator('#machines .metric-dial').first().locator('.scale-labels text').count(),5);
    assert.deepEqual(await a.page.locator('#machines .machine').first().locator('[data-metric="temperature"] .scale-labels text').allTextContents(),['0','30','60','90','120']);
    const missingSpace=await a.page.evaluate(()=>DFTTelemetry.read({disk:{total_bytes:100,free_bytes:40}}).disk.availablePercent);
    assert.equal(missingSpace,null);
    await a.page.locator('#machines [data-metric="disk"]').first().click();
    assert((await a.page.locator('#dialog-message').innerText()).includes('37,5%'));await a.page.locator('#dialog-confirm').click();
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
    // Check the three requested Desktop resolutions, each scope and every page.
    for(const [width,height] of [[1366,768],[1920,1080],[2560,1440]]){
      await a.page.setViewportSize({width,height});await a.page.waitForTimeout(300);
      for(const scope of ['all','pc','truong']){
        await a.page.evaluate(scope=>setScope(scope),scope);
        for(const section of ['overview','tasks','queue','history','mpi','notifications','settings','native']){
          await a.page.evaluate(section=>select(section),section);
          assert(await a.page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth),'Root scroll '+width+'x'+height+' '+scope+' '+section);
          const clipped=await a.page.evaluate(()=>[...document.querySelectorAll('header button,header .brand-title,header .header-meta')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left<0||r.right>innerWidth||r.bottom>document.querySelector('header').getBoundingClientRect().bottom)}).length);
          assert.equal(clipped,0,'Header overflow');
        }
      }
      await a.page.evaluate(()=>{setScope('all');select('overview')});await a.page.waitForTimeout(300);
      const overview = await a.page.evaluate(() => {
        const grid = document.querySelector('#machines').getBoundingClientRect();
        const cards = [...document.querySelectorAll('#machines .machine')];
        return {
          visible: cards.every(card => card.getBoundingClientRect().bottom <= grid.bottom + 1),
          label: parseFloat(getComputedStyle(document.querySelector('.metric-label')).fontSize),
          reading: parseFloat(getComputedStyle(document.querySelector('.metric-reading')).fontSize)
        };
      });
      assert(overview.visible && overview.label >= 16 && overview.reading >= 27, `Overview readability at ${width}: ${JSON.stringify(overview)}`);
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
    for(const scale of [1,1.25,1.375,1.5]){
      const viewport={width:Math.round(1902/scale),height:Math.round(866/scale)};
      const screen=await device(false,{viewport,deviceScaleFactor:scale});
      await screen.page.evaluate(async()=>{clearInterval(timer);await refresh()});
      assert.match(await screen.page.locator('#machines .machine').first().innerText(),/Ngoại tuyến/);
      const hp=screen.page.locator('#machines .machine').last();
      assert.deepEqual(await hp.locator('.metric-reading').allTextContents(),['98%','12%','91°C','4%']);
      assert.equal(await hp.locator('.gauge-needle').count(),4);
      assert.equal(await screen.page.locator('#machines .machine').first().locator('.gauge-needle').count(),0);
      await checkOverview(screen.page);
      if(scale===1 || scale===1.375) await screen.page.screenshot({path:path.join(root,'.preview','reference-'+scale+'.png')});
      if(scale===1) {
        assert.equal(await screen.page.locator('[data-connection],#connections,#interval,#refresh').count(),0);
        const retry=screen.page.waitForRequest(r=>r.url()==='https://pc.tail9fca90.ts.net/api/central-summary');
        await screen.page.evaluate(()=>{localStorage.setItem('ui:interval','0');schedule()});
        await retry;
        await screen.page.waitForFunction(()=>!busy);
        assert(await screen.page.locator('#overview').isVisible());
        await screen.page.getByRole('button',{name:'Xem chi tiết HP Z840'}).click();
        await screen.page.locator('#host-summary .instrument-grid').screenshot({path:path.join(root,'.preview','dong-ho-hp-z840.png')});
      }
      await screen.context.close();
    }
    offlineHost=null;dataByHost.truong=previousHP;
    const wrongFonts=await a.page.evaluate(()=>[...document.querySelectorAll('body *')].filter(el=>!getComputedStyle(el).fontFamily.startsWith('Arial')).map(el=>el.tagName));
    assert.deepEqual(wrongFonts,[],'Mixed fonts');
    // Long lists scroll inside their own table area.
    const oldJobs=dataByHost.pc.jobs;
    dataByHost.pc.jobs=[...oldJobs,...Array.from({length:120},(_,i)=>({id:1000+i,state:'finished',command:'long DFT task '+i,directory:'/home/user/project/'+('directory/').repeat(20),elapsed:8000,code:0}))];
    await a.page.evaluate(async()=>{setScope('pc');await refresh();select('history')});
    const list=await a.page.locator('#jobtable').evaluate(e=>({scroll:e.scrollHeight,height:e.clientHeight}));assert(list.scroll>list.height);
    assert(await a.page.evaluate(()=>document.documentElement.scrollHeight===innerHeight));
    await a.page.setViewportSize({width:1366,height:768});await a.page.waitForTimeout(300);await a.page.screenshot({path:path.join(root,'.preview','console-host-pc-1366x768.png')});
    await a.page.locator('#jobtable').evaluate(e=>e.scrollTop=e.scrollHeight);assert(await a.page.locator('#jobtable').evaluate(e=>e.scrollTop>0));
    dataByHost.pc.jobs=oldJobs;
    // Use identical job IDs on both machines to prove command routing is by host.
    await a.page.evaluate(async()=>{await refresh();setScope('truong')});
    assert.equal(await a.page.locator('#machinefilter').inputValue(),'truong');assert(await a.page.locator('#machinefilter').isDisabled());
    assert.equal(await a.page.locator('#jobtable [data-host="pc"]').count(),0);
    const beforeGuard=requests.filter(r=>r.body?.action==='cancel').length;
    await a.page.evaluate(()=>jobAction({dataset:{host:'pc',id:'99',action:'cancel'}}));
    assert.equal(requests.filter(r=>r.body?.action==='cancel').length,beforeGuard);
    await a.page.locator('[data-id="1"][data-action="hold"]').click();await a.page.locator('#dialog-cancel').click();assert.equal(dataByHost.truong.jobs.find(j=>j.id===1).state,'queued');
    async function action(selector,{prompt}={}){
      const response=a.page.waitForResponse(r=>r.url().endsWith('/api/central-control')&&r.request().postDataJSON()?.action&&r.request().postDataJSON().action!=='push/status');
      await a.page.locator(selector).first().click();
      if(prompt){await a.page.locator('#dialog-input').fill(prompt);await a.page.locator('#dialog-confirm').click()}
      await a.page.locator('#action-dialog').waitFor({state:'visible'});await a.page.locator('#dialog-confirm').click();
      await response;
      await a.page.waitForFunction(()=>!operating&&!busy);await a.page.waitForTimeout(50);
    }
    await action('[data-id="1"][data-action="hold"]');assert.equal(dataByHost.truong.jobs.find(j=>j.id===1).state,'held');assert.equal(dataByHost.pc.jobs.find(j=>j.id===1).state,'queued');
    await action('[data-id="1"][data-action="resume"]');
    await a.page.evaluate(()=>select('queue'));
    await action('[data-id="2"][data-action="up"]');assert.equal(dataByHost.truong.jobs.filter(j=>j.state==='queued')[0].id,2);
    await action('[data-id="2"][data-action="down"]');
    await action('[data-id="1"][data-action="swap"]',{prompt:'3'});
    await a.page.evaluate(()=>select('history'));await action('[data-id="101"][data-action="rerun"]');assert.equal(dataByHost.truong.jobs.find(j=>j.id===101).state,'queued');
    await a.page.evaluate(()=>select('mpi'));assert((await a.page.locator('#mpi-table').innerText()).includes('24'));await action('#mpi-table [data-action="cancel"]');assert(!dataByHost.truong.jobs.some(j=>j.id===99));assert(dataByHost.pc.jobs.some(j=>j.id===99));
    await a.page.evaluate(()=>select('queue'));await action('[data-id="101"][data-action="cancel"]');
    await a.page.evaluate(()=>select('notifications'));const readResponse=a.page.waitForResponse(r=>r.request().postDataJSON()?.action==='push/read');await a.page.locator('[data-history="1"][data-push="read"]').click();await readResponse;await a.page.waitForFunction(()=>!operating&&!busy);assert.equal(notices.truong.count,0);assert.equal(notices.pc.count,1);
    await action('[data-push="clear"]');assert.equal(notices.truong.history.length,0);
    // Original UI stays in the same browser tab and targets the selected host.
    const pageCount=a.context.pages().length;
    await a.page.evaluate(()=>select('native'));
    assert(await a.page.locator('#frame').isHidden());
    assert.equal(await a.page.locator('#native-chooser .host-link').getAttribute('href'),'https://truong.tail9fca90.ts.net/');
    await a.page.locator('#native-chooser [data-embed="truong"]').click();
    await a.page.frameLocator('#frame').locator('#native-test').click();assert.equal(a.context.pages().length,pageCount);assert((await a.page.frameLocator('#frame').locator('#native-test').innerText()).includes('Đã chạy'));
    assert.equal(await a.page.locator('#frame').getAttribute('src'),'https://truong.tail9fca90.ts.net/');
    offlineHost='truong';await a.page.evaluate(()=>refresh());assert((await a.page.locator('#connection-status').innerText()).includes('ngoại tuyến'));
    await a.page.locator('[data-scope="pc"]').click();assert((await a.page.locator('#connection-status').innerText()).includes('trực tuyến'));assert(await a.page.locator('#jobtable [data-action="cancel"]').count()>0);
    offlineHost=null;await a.page.evaluate(()=>refresh());
    const controls=requests.filter(r=>r.body?.action&&!r.body.action.startsWith('push/'));
    assert(controls.length>=8);assert(controls.every(r=>new URL(r.url).hostname==='truong.tail9fca90.ts.net'));
    await a.page.evaluate(()=>setScope('all'));await a.page.setViewportSize({width:390,height:844});await a.page.waitForTimeout(300);
    await a.page.locator('#menu-toggle').click();await a.page.locator('#nav [data-tab="settings"]').click();
    assert.equal(await a.page.evaluate(()=>document.body.classList.contains('menu-open')),false);
    await a.page.locator('#art-toggle').click();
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
    assert.equal(await future.page.locator('[data-scope]').count(),4);
    await future.page.locator('#next-machines').click();
    assert.equal(await future.page.getByRole('button',{name:'Xem chi tiết HPC mới'}).count(),1);
    await future.page.locator('#prev-machines').click();
    assert.equal(await future.page.locator('#machines .machine').count(),2);
    await future.page.locator('[data-scope="hpc"]').click();assert.equal(await future.page.locator('#machinefilter').inputValue(),'hpc');assert.equal(await future.page.locator('#jobtable [data-host="pc"]').count(),0);await future.context.close();
    unauthorized=true;
    await a.page.evaluate(()=>{select('settings');return refresh()});
    await a.page.evaluate(()=>setScope('truong','queue'));
    await a.page.locator('#host-handoff:visible').waitFor();
    assert(await a.page.locator('#work').isHidden());
    await a.page.locator('#host-handoff [data-install-host]').click();
    assert((await a.page.locator('#dialog-message').innerText()).includes('truong.tail9fca90.ts.net'));
    await a.page.locator('#dialog-confirm').click();
    await a.page.locator('#host-handoff a').click();
    assert.equal(a.page.url(),'https://truong.tail9fca90.ts.net/');
    await a.page.locator('#native-test').click();
    await a.page.goBack();await a.page.locator('#host-handoff:visible').waitFor();
    assert(!((await a.page.locator('body').innerText()).includes('API cần quyền')));
    unauthorized=false;await a.page.evaluate(()=>refresh());
    await a.page.locator('#work:visible').waitFor();
    assert(await a.page.locator('#host-handoff').isHidden());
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
    assert(requests.every(r=>!r.headers.authorization),'Token leaked into automatic requests');
    assert.equal(errors.length,0,errors.join('\n'));
    // The installed worker contains one complete release, with no machine APIs.
    const cached=await b.page.evaluate(async()=>{
      await navigator.serviceWorker.ready;
      const cache=await caches.open('dft-central-v26.4');return (await cache.keys()).map(r=>r.url);
    });
    assert(cached.some(url=>url.endsWith('telemetry.js?v=26.4')));
    assert(!cached.some(url=>url.includes('/api/')));
    release='26.4.1';
    await b.page.evaluate(async()=>{const registration=await navigator.serviceWorker.getRegistration();await registration.update()});
    await b.page.waitForFunction(()=>document.querySelector('.version')?.textContent.includes('26.4.1'));
    await b.context.setOffline(true);await b.page.reload();
    assert.equal(await b.page.locator('.metric-dial').count(),8);
    assert((await b.page.locator('.version').innerText()).includes('26.4.1'));
    await b.context.setOffline(false);
    console.log('PASS: host command routing, MPI, queue controls, notifications, native UI, offline isolation; 1366x768/1920x1080/2560x1440, internal scrolling, Arial/header; real-value gauges, unknown sensors, 6 widths/all tabs, token-free requests, 2-device settings, offline retry, honest auth failure, release auto-update and offline reload.');
  } finally {await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
