const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const start = source.indexOf('async function jobAction(button) {');
const end = source.indexOf('function renderNotices()', start);
assert(start >= 0 && end > start);

async function scenario(answer) {
  const host = {id:'pc', name:'PC'};
  const jobs = [
    {id:'335',state:'running',command:'running'},
    {id:'336',state:'queued',command:'first'},
    {id:'337',state:'queued',command:'second'},
    {id:'338',state:'queued',command:'new'},
  ];
  const calls = {questions:[],alerts:[],controls:[]};
  const resultLabel = {hidden:true};
  const context = {
    hosts:[host], state:{pc:{ok:true,detail:{jobs,queue_error:''}}},
    includesHost:()=>true, workViews:['queue'], tab:'queue', operating:false,
    ui:{ask:async(message,options)=>{calls.questions.push({message,options});return answer;},
        alert:async(message)=>{calls.alerts.push(message)}},
    jobIdentity:job=>({id:job.id,command:job.command}),
    executeJob:async(host,action,body)=>{
      calls.controls.push({host,action,body});
      return {order:['338','337','336']};
    },
    render:()=>{}, $:id=>id==='work-result'?resultLabel:null,
    setText:(element,value)=>{element.textContent=value},
    pendingPolls:new Map(), refreshHost:async()=>{}, refused:()=>false,
  };
  const action = vm.runInNewContext(source.slice(start,end)+'; jobAction',context);
  await action({dataset:{host:'pc',id:'338',action:'swap'},title:'Hoán đổi',textContent:'Hoán đổi'});
  return calls;
}

(async()=>{
  const valid = await scenario('#336');
  assert.equal(valid.questions.length,1,'Swap should use one dialog');
  assert.equal(valid.questions[0].options.confirmText,'Hoán đổi');
  assert.equal(valid.controls.length,1);
  assert.equal(valid.controls[0].action,'swap');
  assert.equal(valid.controls[0].body.other,'336');
  assert.deepEqual(Array.from(valid.controls[0].body.expected),['336','337','338']);

  const invalid = await scenario('999');
  assert.equal(invalid.controls.length,0);
  assert.equal(invalid.alerts.length,1,'Invalid ID should explain why nothing happened');
  console.log('Swap uses one confirmation and reports invalid IDs.');
})().catch(error=>{console.error(error);process.exitCode=1});
