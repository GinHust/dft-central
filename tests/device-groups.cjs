const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'..','management-access.js'),'utf8');
const context=vm.createContext({});
vm.runInContext(source.slice(0,source.indexOf('(() => {')),context);
const pc={id:'pc'},truong={id:'truong'};
const rows=[
  {host:pc,devices:[
    {name:'iPhone',batch:'a'.repeat(32),approved:false},
    {name:'iPhone',batch:'b'.repeat(32),approved:false},
    {name:'Thiết bị cũ',batch:null,approved:false},
  ]},
  {host:truong,devices:[
    {name:'iPhone',batch:'a'.repeat(32),approved:false},
    {name:'iPhone',batch:'b'.repeat(32),approved:true},
  ]},
];
const grouped=context.groupDeviceRows(rows);
assert.equal(grouped.groups.size,2);
assert.equal(grouped.legacy,1);
assert.deepEqual(Array.from(grouped.groups.get('a'.repeat(32)).entries,item=>item.host.id),['pc','truong']);
assert.equal(grouped.groups.get('b'.repeat(32)).entries[1].device.approved,true);
console.log('Device groups keep identically named requests in separate approval batches');
