const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{
  const file=new URL(req.url,'http://local').pathname.slice(1)||'index.html';
  if (!/^[a-z0-9.-]+$/i.test(file)) {res.writeHead(404);res.end();return;}
  try {res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(fs.readFileSync(path.join(root,file)));}
  catch {res.writeHead(404);res.end();}
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']});
  try {
    const context=await browser.newContext({serviceWorkers:'block'});
    await context.addInitScript(()=>{
      for(const id of ['pc','truong']) localStorage.setItem('browser-session:https://'+id+'.tail9fca90.ts.net',
        JSON.stringify({credential:'dftb1.'+'A'.repeat(43),approved:true,admin:true}));
    });
    const invites=[],clearedProcesses=[],cancelledTsp=[];
    await context.route('https://*.tail9fca90.ts.net/**',route=>{
      const req=route.request(),url=new URL(req.url()),host=url.hostname.split('.')[0],method=req.method();
      const headers={'Access-Control-Allow-Origin':base,'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
      if(method==='OPTIONS')return route.fulfill({status:204,headers});
      const body=method==='POST'?req.postDataJSON():null;
      if(url.pathname==='/api/central-browser'&&body?.action==='invite'){
        invites.push({host,...body});return route.fulfill({headers,json:{ticket:body.code,expires_in:120}});
      }
      if(url.pathname==='/api/central-process-history'&&body?.keys){
        clearedProcesses.push({host,keys:body.keys});
        return route.fulfill({headers,json:{action:'remove',deleted:body.keys.length}});
      }
      if(url.pathname==='/api/central-control'&&body?.action==='cancel'){
        cancelledTsp.push({host,id:body.body.id});
        return route.fulfill({headers,json:{ok:true,action:'remove'}});
      }
      const data=url.pathname==='/api/central-gate'?{locked:true}:
        url.pathname==='/api/central-browser'?{approved:true,admin:true}:
        url.pathname==='/api/central-devices'?{devices:Array.from({length:6},(_,i)=>({
          code:'ABCDEFGH',name:'Thiết bị '+(i+1),approved:true,admin:false,primary:false,
          batch:String(i).repeat(32),created:1765000000+i
        }))}:
        url.pathname==='/api/central-session'?{mode:'browser',preferences:true}:
        url.pathname==='/api/central-preferences'?{revision:0,preferences:{}}:
        url.pathname==='/api/central-detail'?{jobs:[],cpu:0,threads:8,ram:{used:1,total:8,percent:12},disk:{total_bytes:100,available_bytes:80}}:
        url.pathname==='/api/central-control'?{count:0,history:[]}:{jobs:[]};
      return route.fulfill({headers,json:data});
    });
    const page=await context.newPage();
    await page.goto(base);
    await page.waitForFunction(()=>document.querySelector('#console-gate')?.hidden===true);
    await page.evaluate(()=>select('settings'));
    await page.locator('[data-settings-tab="permissions"]').click();
    await page.waitForFunction(()=>document.querySelectorAll('.device-card').length===4);
    assert.equal(await page.locator('#management-access details').count(),0);
    assert.equal(await page.locator('.device-card').count(),4);
    await page.locator('[data-device-page="next"]').click();
    assert.equal(await page.locator('.device-card').count(),2);
    await page.locator('[data-device-page="prev"]').click();
    for(const viewport of [{width:1101,height:768},{width:1366,height:768},{width:1920,height:1080},{width:2560,height:1440}]){
      await page.setViewportSize(viewport);
      assert(await page.evaluate(()=>document.querySelector('#management-access').scrollHeight<=document.querySelector('#management-access').clientHeight+1),JSON.stringify(viewport));
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),JSON.stringify(viewport));
    }
    await page.setViewportSize({width:1366,height:768});
    if(process.env.DFT_CAPTURE) await page.screenshot({path:path.join(root,'.preview','permissions-1366.png')});
    await page.locator('#create-access + button').click();
    await page.locator('#dialog-confirm').click();
    await page.waitForFunction(()=>document.querySelector('#access-url')?.value.length===6);
    assert.equal(invites.length,2);
    assert.equal(invites[0].code,invites[1].code);
    assert.equal(invites[0].batch,invites[1].batch);
    assert.match(await page.locator('#access-url').inputValue(),/^[0-9]{6}$/);
    assert(await page.evaluate(()=>document.querySelector('#management-access').scrollHeight<=document.querySelector('#management-access').clientHeight+1));
    await page.locator('#work-hosts [data-work-host="pc"]').click();
    await page.locator('#create-access + button').click();
    await page.locator('#dialog-confirm').click();
    await page.waitForFunction(()=>document.querySelector('#access-url')?.value.length===6);
    assert.equal(invites.length,3);
    assert.equal(invites[2].host,'pc');
    await page.locator('[data-settings-tab="general"]').click();
    assert.equal(await page.getByText('Ứng dụng DFT Console').count(),0);
    await page.setViewportSize({width:1366,height:768});
    assert(await page.evaluate(()=>document.querySelector('#resources').scrollHeight<=document.querySelector('#resources').clientHeight+1));
    await page.setViewportSize({width:390,height:844});
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('#console-gate')?.hidden===true);
    await page.evaluate(()=>select('settings'));
    await page.locator('[data-settings-tab="permissions"]').click();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(process.env.DFT_CAPTURE) await page.screenshot({path:path.join(root,'.preview','permissions-mobile.png')});
    await page.evaluate(()=>{
      chooseWorkHost('');
      state.pc.history={count:2,history:[]};
      state.truong.history={count:3,history:[]};
      store.set('ui:notice-host:pc',false);
      select('notifications');render();
    });
    assert.equal(await page.locator('#badge').innerText(),'3');
    assert.equal(await page.locator('.notice-summary').count(),1);
    await page.evaluate(()=>{store.set('ui:notice-host:pc',true);render();});
    assert.equal(await page.locator('#badge').innerText(),'5');
    assert.equal(await page.locator('.notice-summary').count(),2);
    const processRow=await page.evaluate(()=>{
      clearInterval(timer);
      chooseWorkHost('pc');
      state.pc.detail={jobs:[{id:'P999001',source:'process',state:'running',command:'python3 strain.py',
        directory:'/home/pc/project',elapsed:83}],mpi:[]};
      state.pc.ok=true;
      select('tasks');
      return {text:document.querySelector('#jobtable')?.innerText,
        actions:[...document.querySelectorAll('#jobtable [data-action]')].map(button=>button.dataset.action)};
    });
    assert.match(processRow.text,/python3 strain.py/);
    assert(!processRow.actions.some(action=>['cancel','hold','rerun','reorder','swap'].includes(action)));
    await page.evaluate(()=>{
      state.pc.detail={jobs:[{id:'P999001',source:'process',history_key:'a'.repeat(32),state:'finished',
        command:'python3 mpi.py',directory:'/home/pc/project',code:null,elapsed:null}],mpi:[]};
      state.pc.ok=true;select('history');render();
    });
    await page.locator('#jobtable [data-action="clear-process"]').click();
    await page.locator('#dialog-confirm').click();
    await page.waitForFunction(()=>document.querySelector('#jobtable')?.textContent?.includes('Chưa có tác vụ đã kết thúc.'));
    assert.equal(clearedProcesses.length,1);
    assert.equal(clearedProcesses[0].host,'pc');
    assert.equal(clearedProcesses[0].keys[0],'a'.repeat(32));
    await page.evaluate(()=>{
      state.pc.detail={jobs:[
        {id:'P999002',source:'process',history_key:'b'.repeat(32),state:'finished',command:'python3 mpi2.py',directory:'/home/pc/project',code:null},
        {id:'7',state:'finished',command:'pw.x',directory:'/home/pc/project',code:0}
      ],mpi:[]};state.pc.ok=true;select('history');render();
    });
    await page.locator('#clear-history').click();
    await page.locator('#dialog-confirm').click();
    await page.waitForFunction(()=>document.querySelector('#jobtable')?.textContent?.includes('Chưa có tác vụ đã kết thúc.'));
    assert.equal(clearedProcesses.length,2);
    assert.equal(clearedProcesses[1].keys[0],'b'.repeat(32));
    assert.equal(cancelledTsp.length,1);
    assert.equal(cancelledTsp[0].id,'7');
    console.log('Permission UI: 6-digit code for both hosts and PC-only scope passed');
    await context.close();
  } finally {await browser.close();server.close();}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
