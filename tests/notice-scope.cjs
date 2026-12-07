const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const hosts=[{id:'pc',consoleAllowed:true},{id:'truong',consoleAllowed:true}];
const data={pc:{'notice:pc':true},truong:{'notice:truong':false}};
const calls=[];
const values=new Map();
let latest={};
const context={hosts,navigator:{onLine:true},document:{hidden:false,addEventListener(){}},
  addEventListener(){},setTimeout,clearTimeout,Date,Object,console};
context.globalThis=context;
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','device-sync.js'),'utf8'),context);
const store={get:key=>values.get(key),set:(key,value)=>values.set(key,value)};
async function request(host,path,body){
  assert.equal(path,'/api/central-preferences');
  calls.push({host:host.id,patch:body?.patch||null});
  if(body?.patch) Object.assign(data[host.id],body.patch);
  return {revision:1,preferences:{...data[host.id]}};
}
(async()=>{
  context.DFTSync.start({store,request,status(){},apply:result=>{latest={...result}}});
  await new Promise(resolve=>setTimeout(resolve,10));
  await context.DFTSync.sync();
  assert.equal(latest['notice:pc'],true);
  assert.equal(latest['notice:truong'],false);
  context.DFTSync.change('notice:truong',true);
  await context.DFTSync.sync();
  assert.equal(data.truong['notice:truong'],true);
  assert.equal(data.pc['notice:pc'],true);
  assert(calls.some(call=>call.host==='truong'&&call.patch?.['notice:truong']===true));
  assert(!calls.some(call=>call.host==='pc'&&call.patch?.['notice:truong']!==undefined));
  hosts[0].consoleAllowed=false;
  context.DFTSync.change('notice:truong',false);
  await context.DFTSync.sync();
  assert.equal(data.truong['notice:truong'],false);
  console.log('Notification switches use each permitted host monitor');
})().catch(error=>{console.error(error);process.exitCode=1});
