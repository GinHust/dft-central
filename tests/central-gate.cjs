const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
const start=source.indexOf('async function fetchHost(');
const end=source.indexOf('const tailnetRoutes',start);
assert.ok(start>=0 && end>start);
const requests=[];
const context={
  AbortController,setTimeout,clearTimeout,
  DFTBrowser:{credential:()=> 'dftb1.'+'A'.repeat(43)},
  store:{get:()=>null},legacyFirst:new Set(),
  refused:response=>[401,403].includes(response.status),
  fetch:async(url,options)=>{
    requests.push({url,headers:options.headers});
    return {ok:true,status:200,json:async()=>({locked:true})};
  },
};
vm.createContext(context);
vm.runInContext(source.slice(start,end),context);
(async()=>{
  const host={id:'pc',url:'https://pc.tail9fca90.ts.net'};
  await context.fetchHost(host,host.url,'/api/central-gate');
  await context.fetchHost(host,host.url,'/api/central-session');
  assert.equal(requests[0].headers.Authorization,undefined);
  assert.equal(requests[1].headers.Authorization,'Bearer dftb1.'+'A'.repeat(43));
  console.log('Central gate stays unsigned; protected session uses browser credential');
})().catch(error=>{console.error(error);process.exitCode=1;});
