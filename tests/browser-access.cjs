const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

const values = new Map();
const hosts = ['pc','truong'].map(id=>({id,name:id,url:`https://${id}.tail9fca90.ts.net`}));
const requests = [];
const context = {
  URL, TextEncoder, crypto:webcrypto, btoa, hosts, initialMachine:false,
  location:{href:'https://ginhust.github.io/dft-central/?release=26.31',hash:''},
  history:{replaceState(){}}, navigator:{onLine:true,locks:{request:async(_name,work)=>work()}},
  document:{hidden:false,getElementById:()=>({textContent:'',hidden:true}),addEventListener(){}},
  store:{get:key=>values.get(key),set:(key,value)=>values.set(key,value)},
  localStorage:{removeItem:key=>values.delete(key)},
  dispatchEvent(){},addEventListener(){},Event:class{},CustomEvent:class{},
  AbortController,setTimeout:(fn,ms)=>{const timer=setTimeout(fn,ms);timer.unref();return timer;},clearTimeout,
  fetch:async(url,options)=>{
    requests.push({url,options});
    return {status:200,json:async()=>({approved:true,admin:true})};
  },
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','browser-access.js'),'utf8'),context);

(async()=>{
  values.set('browser-session:'+hosts[0].url,{credential:'dftb1.'+'C'.repeat(43),approved:true,linkId:'old'});
  for (const host of hosts) {
    const link=`https://ginhust.github.io/dft-central/#manage=${host.id}.${'A'.repeat(43)}`;
    const result=await context.DFTBrowser.importLink(link,'Thiết bị kiểm thử');
    assert.deepEqual(Array.from(result.ready),[host.name]);
    assert.equal(context.DFTBrowser.status(host),'Đã trở thành admin.');
    assert.ok(context.DFTBrowser.credential(host));
    assert.equal((await context.DFTBrowser.verify(host)).approved,true);
  }
  assert.equal(requests.length,4);
  for (const {options} of requests.filter(item=>item.options.method==='POST')) {
    assert.equal(JSON.parse(options.body).name,'Thiết bị kiểm thử');
  }
  console.log('Browser access: immediate bootstrap links for both hosts passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
