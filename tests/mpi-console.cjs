const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'..','app.js'),'utf8');
const start=source.indexOf('function renderMPI()');
const end=source.indexOf('const actionIcons =',start);
assert(start>=0 && end>start);
const host={id:'truong',name:'truong'};
const station={ok:true,detail:null,sharedMpi:[{job_id:'P100',pid:'100',ranks:null,
  command:'python3 run.py',directory:'calc',elapsed:'20',kind:'script'}]};
const output={};
const context={
  state:{truong:station},visibleHosts:()=>[host],updateWorkBar:()=>{},
  $:id=>({id}),setText:(element,value)=>{output[element.id]=value},
  patchMarkup:(element,value)=>{output[element.id]=value},
  sourceName:()=>'<span>truong</span>',esc:value=>String(value),
  fmt:value=>value==null?'—':String(value),elapsed:value=>String(value??'—'),
  statusBadge:(_,label)=>'<span>'+label+'</span>',
  jobButton:()=>'<button>Dừng</button>',
};
const renderMPI=vm.runInNewContext(source.slice(start,end)+'; renderMPI',context);
renderMPI();
assert.match(output['mpi-table'],/python3 run\.py/);
assert.match(output['mpi-table'],/chưa thấy tiến trình MPI/);
assert.doesNotMatch(output['mpi-table'],/<button>Dừng<\/button>/);
station.detail={jobs:[{id:'2',state:'running',command:'pw.x'}],mpi:[
  {job_id:'2',pid:'300',ranks:8,command:'mpirun -np 8 pw.x',directory:'calc',elapsed:'8'}]};
renderMPI();
assert.match(output['mpi-table'],/mpirun -np 8 pw\.x/);
assert.match(output['mpi-table'],/<button>Dừng<\/button>/);
assert.match(source,/const wantsList = workViews\.includes\(tab\)/);
console.log('MPI tab shows shared script status and managed launcher details.');
