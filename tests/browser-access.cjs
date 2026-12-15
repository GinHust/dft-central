const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

const values = new Map();
const hosts = ['pc','truong'].map(id=>({id,name:id,url:`https://${id}.tail9fca90.ts.net`}));
hosts[1].legacyUrls=['https://truongpc.tail9fca90.ts.net',hosts[1].url];
hosts[1].url='https://trgpc.tail9fca90.ts.net';
const requests = [];
const context = {
  URL, TextEncoder, crypto:webcrypto, btoa, hosts, initialMachine:false,
  location:{href:'https://ginhust.github.io/dft-central/?release=26.40',hash:''},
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
  values.set('browser-session:'+hosts[1].legacyUrls[0],{credential:'dftb1.'+'D'.repeat(43),approved:true,admin:true});
  assert.equal(context.DFTBrowser.credential(hosts[1]),'dftb1.'+'D'.repeat(43));
  assert.equal(values.get('browser-session:'+hosts[1].url).approved,true);
  for (const host of hosts) {
    const link=`https://ginhust.github.io/dft-central/#manage=${host.id}.${'A'.repeat(43)}`;
    const result=await context.DFTBrowser.importLink(link,'Thiết bị kiểm thử');
    assert.deepEqual(Array.from(result.ready),[host.name]);
    assert.equal(context.DFTBrowser.status(host),'Đã trở thành admin.');
    assert.ok(context.DFTBrowser.credential(host));
    assert.equal((await context.DFTBrowser.verify(host)).approved,true);
  }
  assert.equal(requests.length,4);
  assert(requests.filter(item=>item.url.includes('trgpc')).every(item=>item.url.startsWith(hosts[1].url)));
  for (const {options} of requests.filter(item=>item.options.method==='POST')) {
    assert.equal(JSON.parse(options.body).name,'Thiết bị kiểm thử');
  }
  const batch='f'.repeat(32);
  const combined='https://ginhust.github.io/dft-central/#manage='+
    hosts.map(host=>host.id+'.'+'B'.repeat(43)).join('~')+'~b.'+batch;
  const combinedResult=await context.DFTBrowser.importLink(combined,'iPhone mới');
  assert.deepEqual(Array.from(combinedResult.ready),['pc','truong']);
  const paired=requests.filter(item=>item.options.method==='POST').slice(-2).map(item=>JSON.parse(item.options.body));
  assert.ok(paired.every(body=>body.batch===batch && body.name==='iPhone mới'));
  console.log('Browser access: immediate bootstrap links for both hosts passed');
})().catch(error=>{console.error(error);process.exitCode=1;});
