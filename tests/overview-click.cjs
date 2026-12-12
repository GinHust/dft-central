const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '..', 'app.js'), 'utf8');
const html = fs.readFileSync(require('node:path').join(__dirname, '..', 'index.html'), 'utf8');
assert.match(html,/<button data-tab="overview"[^>]+id="header-home"/);
assert(html.indexOf('id="header-home"') < html.indexOf('id="bell"'));
const start = source.indexOf('function jobRow(');
const end = source.indexOf('function machine(', start);
assert(start >= 0 && end > start);
const host = {id:'pc',name:'PC',url:'https://pc.example.test'};
const context = {
  state:{pc:{ok:true,detail:{jobs:[]},data:{folders:{running:'run',queued:'next'}}}},
  icon:() => '<svg></svg>',
  fmt:value => String(value),
  folderLabel:value => value || '',
  esc:value => String(value),
  elapsed:value => String(value),
};
const jobRow = vm.runInNewContext(source.slice(start,end)+'; jobRow',context);
const running = jobRow(host,'running',{id:'P1',source:'process',command:'python3 run.py',directory:'/calc',elapsed:10},1);
const queued = jobRow(host,'queued',{id:'2',command:'mpirun pw.x',directory:'/next'},1);
assert.match(running,/<a class="job-heading" href="https:\/\/pc\.example\.test\/" rel="noreferrer"/);
assert.doesNotMatch(running,/data-job-list=/);
const secondHost = {id:'truong',name:'truong',url:'https://truong.example.test'};
context.state.truong = {ok:true,data:{folders:{running:'run'}}};
assert.match(jobRow(secondHost,'running',null,1),/href="https:\/\/truong\.example\.test\/"/);
assert.doesNotMatch(jobRow(secondHost,'running',null,0),/<a\b/);
assert.match(queued,/data-job-list="queued"/);
assert.doesNotMatch(queued,/<a\b|href=/);
assert.match(source,/tab === 'queue' && !\['running','held','queued','hold_review'\]/);
assert.match(source,/job\.source === 'process' \? '<span class="job-source">Ngoài TSP<\/span>'/);
console.log('Overview running links open the matching monitor, and waiting buttons stay in the Console.');
