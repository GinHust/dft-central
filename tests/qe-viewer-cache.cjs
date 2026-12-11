const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'..');
const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
const sw = fs.readFileSync(path.join(root,'sw.js'),'utf8');
const version = sw.match(/const VERSION = '([^']+)'/)[1];
const viewer = './qe-viewer.html?v='+version+'&embed=1';
assert(html.includes('data-src="'+viewer.slice(2).replace('&','&amp;')+'"'));
assert(fs.existsSync(path.join(root,'qe-viewer.html')));
const handlers = {}, matched = [], cached = [];
const scope = 'https://example.test/dft-central/';
const context = {
  URL, Request, importScripts(){}, fetch(){throw Error('Unexpected network request');},
  self:{location:{origin:new URL(scope).origin},registration:{scope},addEventListener:(name,cb)=>handlers[name]=cb,skipWaiting(){}},
  caches:{open:async()=>({addAll:async files=>cached.push(...files),match:async key=>{matched.push(key);return 'cached';}})}
};
// Resolve relative Request URLs as a real worker does.
context.Request = function(url,opts){return new Request(new URL(url,scope),opts);};
vm.runInNewContext(sw,context);
(async()=>{
 let promise; handlers.install({waitUntil:p=>promise=p});await promise;
 assert(cached.some(req=>req.url===new URL(viewer,scope).href));
 function navigate(url){handlers.fetch({request:{url,method:'GET',mode:'navigate'},respondWith:p=>promise=p});return promise;}
 await navigate(new URL(viewer,scope).href);assert.equal(matched.at(-1),viewer);
 await navigate(scope+'?muc=view');assert.equal(matched.at(-1),'./index.html');
 console.log('QE Viewer: versioned precache and separate iframe navigation passed.');
})().catch(error=>{console.error(error);process.exitCode=1});
