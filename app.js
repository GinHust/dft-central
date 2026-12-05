
const paths={home:'M3 10l9-7 9 7v11h-7v-7h-4v7H3z',layers:'M12 3 2 8l10 5 10-5-10-5z M2 12l10 5 10-5 M2 16l10 5 10-5',queue:'M4 4h16v5H4z M4 15h16v5H4z M8 6h1 M8 17h1',chart:'M4 20V12h3v8z M10 20V8h3v12z M16 20V3h3v17z',bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4',settings:'M12 2l2 3 4 0 1 4 3 3-3 3-1 4h-4l-2 3-2-3H6l-1-4-3-3 3-3 1-4h4z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',server:'M3 3h18v7H3z M3 14h18v7H3z M6 6h1 M6 17h1 M11 6h7 M11 17h7',cpu:'M6 6h12v12H6z M9 2v4 M15 2v4 M9 18v4 M15 18v4 M2 9h4 M2 15h4 M18 9h4 M18 15h4 M9 9h6v6H9z',activity:'M2 12h5l3-9 4 18 3-9h5',play:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M10 7l7 5-7 5z',folder:'M3 5h7l2 3h9v12H3z',refresh:'M20 7V2 M20 7h-5 M20 7a9 9 0 1 0 1 10',user:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M6 19v-2l3-2h6l3 2v2',bolt:'M13 2 4 14h7l-1 8 10-12h-8z',external:'M13 3h8v8 M21 3l-9 9 M10 3H3v18h18v-7',clock:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M12 6v6l4 2'};const icon=k=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[k]||paths.grid}"/></svg>`;
const hosts=DFTHosts.filter((h,index,list)=>{try{const url=new URL(h.url);return /^[a-z0-9_-]+$/.test(h.id)&&typeof h.name==='string'&&url.protocol==='https:'&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash&&list.findIndex(item=>item.id===h.id)===index}catch{return false}}).map(h=>({...h,url:new URL(h.url).origin}));const $=id=>document.getElementById(id);const store={get:k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};const n=x=>typeof x==='number'&&Number.isFinite(x)?x:null;const fmt=(x,s='')=>n(x)===null?'—':Math.round(x*10)/10+s;const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));let state=Object.fromEntries(hosts.map(h=>[h.id,{data:store.get('snapshot:'+h.id),ok:false,detail:null,history:null,reason:'Chưa kết nối',series:[]} ]));let tab='overview',activeHost=null,busy=false,operating=false,timer;const menus=[['overview','home','Tổng quan'],['tasks','layers','Quản lý tác vụ'],['queue','queue','Hàng đợi (TSP)'],['history','chart','Lịch sử tính toán'],['mpi','cpu','Tiến trình MPI'],['notifications','bell','Thông báo'],['settings','settings','Cài đặt'],['native','external','Giao diện gốc']];$('nav').innerHTML=menus.map(([id,k,t])=>`<button data-tab="${id}" title="${t}" aria-label="${t}">${icon(k)}<span class="nav-label">${t}</span></button>`).join('');$('bell').innerHTML=icon('bell')+'<span id="badge" hidden></span>';$('user').innerHTML=icon('settings');$('quick').innerHTML=[['tasks','layers','Quản lý tác vụ'],['queue','queue','Sắp xếp hàng đợi'],['mpi','cpu','Tiến trình MPI'],['resources','chart','Tài nguyên máy'],['notifications','bell','Thông báo']].map(([t,k,l])=>`<button data-tab="${t}">${icon(k)}${l}</button>`).join('');
$('scope-tabs').innerHTML='<button data-scope="all" class="scope-tab active">'+icon('grid')+'<span>Tổng quan</span></button>'+hosts.map(h=>'<button class="scope-tab" data-scope="'+esc(h.id)+'"><span class="host-dot" data-dot="'+esc(h.id)+'"></span><span>'+esc(h.name)+'</span></button>').join('');
for(const id of ['machinefilter','notice-host'])$(id).innerHTML='<option value="all">Tất cả máy</option>'+hosts.map(h=>'<option value="'+esc(h.id)+'">'+esc(h.name)+'</option>').join('');
const ui={ask(message,{input=false,info=false,host=null,title='Xác nhận thao tác'}={}){return new Promise(resolve=>{const dialog=$('action-dialog');$('dialog-title').textContent=title;$('dialog-message').textContent=message;$('dialog-native').innerHTML=host?webLink(host,'Mở ứng dụng '+host.name):'';$('dialog-label').hidden=!input;$('dialog-input').value='';$('dialog-cancel').hidden=info;$('dialog-confirm').textContent=info?'Đã hiểu':'Xác nhận';dialog.returnValue='cancel';dialog.addEventListener('close',()=>resolve(dialog.returnValue==='confirm'?(input?$('dialog-input').value.trim():true):false),{once:true});dialog.showModal();(input?$('dialog-input'):info?$('dialog-confirm'):$('dialog-cancel')).focus()})},alert(message){return this.ask(message,{info:true,title:'Thông tin'})}};

function spark(s,id){let pts=s.series, c=id==='pc'?'#249b4d':'#368fd1';if(pts.length<2)return '<div class="spark-wrap"><div class="muted">'+(s.ok?'Chờ thêm mẫu':'Chưa có lịch sử')+'</div></div>';let a=pts.map((v,i)=>`${i*140/(pts.length-1)},${80-v*.7}`).join(' ');return `<div class="spark-wrap"><svg class="spark" viewBox="0 0 140 85" preserveAspectRatio="none"><defs><linearGradient id="spark-fill-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${c}" stop-opacity=".32"/><stop offset="100%" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><polygon points="0,85 ${a} 140,85" fill="url(#spark-fill-${id})"/><polyline points="${a}" fill="none" stroke="${c}" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`}function elapsed(x){let z=Number(x);if(x===null||x===undefined||x===''||!Number.isFinite(z))return esc(x||'—');return [Math.floor(z/3600),Math.floor(z%3600/60),Math.floor(z%60)].map(v=>String(v).padStart(2,'0')).join(':')}function stat(l,v,k){return `<div class="stat">${icon(k)}<div>${l}<b>${v}</b></div></div>`}function totals(){let live=hosts.filter(h=>state[h.id].ok).map(h=>state[h.id].data),sum=f=>live.length&&live.every(d=>n(f(d))!==null)?live.reduce((a,d)=>a+f(d),0):null;return stat('Máy chủ trực tuyến',live.length+' / '+hosts.length,'server')+stat('Tổng số luồng CPU',fmt(sum(d=>d.threads)),'cpu')+stat('Đang thực thi',fmt(sum(d=>d.queue_error?null:d.counts?.running)),'activity')+stat('Đang chờ',fmt(sum(d=>d.queue_error?null:d.counts?.queued)),'layers')}
function webLink(host, label = 'Mở ứng dụng gốc') {
  return `<a class="host-link" href="${esc(host.url)}/" aria-label="Mở ứng dụng gốc ${esc(host.name)}" rel="noreferrer">${esc(label)} ${icon('external')}</a>`;
}
function appURL(host, section) {
  const url = new URL(location.href);
  if (host) url.searchParams.set('may',host.id);
  else url.searchParams.delete('may');
  if (section === (host ? 'tasks' : 'overview')) url.searchParams.delete('muc');
  else url.searchParams.set('muc',section);
  return url;
}
function appLink(host) {
  if (state[host.id].manageInNative) return webLink(host);
  return `<a class="host-link" href="${esc(appURL(host,'tasks').href)}" data-app-host="${host.id}">Mở ứng dụng ${esc(host.name)}</a>`;
}
function machine(host) {
  const snapshot = state[host.id];
  const data = snapshot.data || {};
  const job = snapshot.detail?.jobs?.find(item => item.state === 'running');
  const mpi = job && snapshot.detail?.mpi?.find(item => String(item.job_id) === String(job.id));
  const model = typeof data.cpu_model === 'string' ? data.cpu_model : '';
  const connected = snapshot.ok;
  const counts = data.counts || {};
  const photo = host.image
    ? `<img class="tower" src="${esc(host.image)}" alt="">`
    : '';
  const status = connected ? 'Trực tuyến' : snapshot.manageInNative ? 'Ứng dụng gốc' : snapshot.reason === 'Chưa kết nối' ? 'Đang kết nối' : 'Ngoại tuyến';
  const cached = snapshot.data && !connected;
  const identity = cached ? 'Số liệu đã lưu' : model || new URL(host.url).host;
  const identityTitle = cached ? [identity, data.updated, model].filter(Boolean).join(' · ') : model;
  const signal = `<span class="pill ${connected ? '' : 'off'}" title="${esc(snapshot.reason || 'Dữ liệu trực tiếp')}">${status}</span>`;
  const header = `<div class="hardware">${photo}
    <div class="host-identity"><h3>${activeHost ? esc(host.name) : `<button class="host-title" data-detail="${host.id}" aria-label="Xem chi tiết ${esc(host.name)}">${esc(host.name)} <span aria-hidden="true">›</span></button>`}</h3><p class="${cached ? 'stale-note' : ''}" title="${esc(identityTitle || identity)}">${esc(identity)}</p></div>
    ${signal}</div>`;
  let content;
  if (snapshot.data) {
    const name = job?.directory?.replace(/^\/home\/[^/]+\//, '') || job?.command;
    const activity = name || (connected && snapshot.detail && !data.queue_error ? 'Chưa có tác vụ chạy' : 'Chưa có dữ liệu tác vụ');
    content = `<div class="current">
        <div><strong title="${esc(activity)}">${esc(activity)}</strong>${job && job.command !== activity ? `<small title="${esc(job.command)}">${esc(job.command)}${mpi?.ranks ? ' · MPI '+fmt(mpi.ranks) : ''}</small>` : ''}</div>
        ${job ? `<span class="time">${icon('clock')} ${elapsed(job.elapsed)}</span>` : ''}
      </div>`;
  } else {
    const connecting = status === 'Đang kết nối';
    const reason = snapshot.manageInNative ? 'Quản lý tác vụ bằng ứng dụng gốc của máy.' : 'Console sẽ tự cập nhật khi máy sẵn sàng.';
    content = `<div class="current host-empty"><div><strong>${connecting ? 'Đang lấy số liệu…' : 'Chưa nhận được số liệu'}</strong>
      ${connecting ? '' : `<small title="${esc(reason)}">${esc(reason)}</small>`}</div>
      </div>`;
  }
  return `<article class="machine${snapshot.data ? '' : ' no-sample'}" aria-label="${esc(host.name)}">${header}
    ${DFTTelemetry.render(data, !connected)}
    <div class="trend-row"><span>Xu hướng CPU</span>${spark(snapshot,host.id)}</div>
    ${content}
    <div class="machine-foot">
      <div class="host-counts"><button data-list="tasks" data-host="${host.id}"><b>${fmt(counts.running)}</b> đang chạy</button><button data-list="queue" data-host="${host.id}"><b>${fmt(counts.queued)}</b> chờ</button></div>
      <div class="machine-actions">${appLink(host)}</div>
    </div></article>`;
}
async function request(h,path,body){const token=path==='/api/central-preferences'?null:store.get('token:'+h.id);const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),8000);try{let r=await fetch(h.url+path,{method:body?'POST':'GET',credentials:'omit',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:ctl.signal});if(!r.ok){if(r.status===401 || r.status===403){const error=new Error('Máy chủ sử dụng ứng dụng gốc cho thao tác này');error.status=r.status;throw error}let msg='HTTP '+r.status;try{msg=(await r.json()).error||msg}catch{}throw Error(msg)}return await r.json()}finally{clearTimeout(t)}}async function control(h,action,body){return request(h,'/api/central-control',{action,body})}function refused(error) { return error.status === 401 || error.status === 403; }
async function poll(host) {
  const station = state[host.id];
  try {
    const detail = await request(host,'/api/central-detail');
    if (!Array.isArray(detail.jobs)) throw Error('Máy chưa cung cấp danh sách tác vụ');
    if (!Array.isArray(detail.mpi)) detail.mpi = [];
    const counts = {};
    for (const key of ['running','queued','held','hold_review','finished']) {
      counts[key] = detail.jobs.filter(job => job.state === key).length;
    }
    counts.success = detail.jobs.filter(job => job.state === 'finished' && job.code === 0).length;
    counts.failed = detail.jobs.filter(job => job.state === 'finished' && job.code != null && job.code !== 0).length;
    const {jobs, mpi, raw, active_directories, ...summary} = detail;
    station.detail = detail;
    station.data = {...summary,counts,mpi_ranks:mpi.reduce((sum,item) => sum+(Number(item.ranks)||0),0)};
    station.manageInNative = false;
    station.detailError = '';
  } catch (error) {
    station.detail = null;
    station.manageInNative = refused(error);
    station.detailError = error.message;
    try {
      station.data = await request(host,'/api/central-summary');
    } catch (summaryError) {
      station.manageInNative ||= refused(summaryError);
      station.ok = false;
      station.reason = summaryError.message;
      station.history = null;
      station.historyError = station.reason;
      return;
    }
  }
  station.ok = true;
  station.reason = '';
  station.receivedAt = Date.now();
  store.set('snapshot:'+host.id,station.data);
  if (n(station.data.cpu)!==null) station.series = [...station.series.slice(-29),station.data.cpu];
  try {
    const result = await control(host,'push/status',{history:true});
    if (!Array.isArray(result.history)) throw Error('Máy chưa cung cấp lịch sử thông báo');
    station.history = result;
    station.historyError = '';
    station.noticesInNative = false;
  } catch (error) {
    station.history = null;
    station.historyError = error.message;
    station.noticesInNative = refused(error);
  }
}

function safelyApplyHistory(h,x){if(x&&Array.isArray(x.history)){state[h.id].history=x;render()}}
function chosenHosts(){return activeHost?[activeHost]:hosts}
const machinesPerPage = 2;
let machinePage = 0;
function renderMachines() {
  const pages = Math.ceil(hosts.length / machinesPerPage);
  const first = machinePage * machinesPerPage;
  $('machines').innerHTML = hosts.slice(first, first + machinesPerPage).map(machine).join('');
  $('machine-pages').hidden = tab !== 'overview' || pages < 2;
  $('page-number').textContent = (machinePage + 1) + ' / ' + pages;
  $('prev-machines').disabled = machinePage === 0;
  $('next-machines').disabled = machinePage + 1 >= pages;
}
$('prev-machines').onclick = () => { if (machinePage > 0) { machinePage--; renderMachines(); } };
$('next-machines').onclick = () => { if ((machinePage + 1) * machinesPerPage < hosts.length) { machinePage++; renderMachines(); } };
function render(){
 $('totals').innerHTML=totals();renderMachines();
 const live=hosts.filter(h=>state[h.id].ok),latest=Math.max(0,...chosenHosts().map(h=>state[h.id].receivedAt||0));
 const denied = chosenHosts().some(h=>state[h.id].manageInNative);
 $('connection-status').textContent = !navigator.onLine ? 'Thiết bị mất mạng' : activeHost
   ? activeHost.name + (state[activeHost.id].ok ? ' trực tuyến' : denied ? ' · ứng dụng gốc' : ' ngoại tuyến')
   : live.length+'/'+hosts.length+(denied?' máy có số liệu':' máy trực tuyến');
 $('connection-status').classList.toggle('has-offline',!navigator.onLine||chosenHosts().some(h=>!state[h.id].ok));
 $('updated').textContent=latest?'Cập nhật '+new Date(latest).toLocaleTimeString('vi-VN'):'Chưa có dữ liệu';$('updated').title=latest?new Date(latest).toLocaleString('vi-VN'):'';
 for(const h of hosts){const dot=document.querySelector('[data-dot="'+h.id+'"]');if(dot){dot.classList.toggle('online',state[h.id].ok);dot.title=state[h.id].ok?'Trực tuyến':state[h.id].reason}}
 const unread=chosenHosts().reduce((a,h)=>a+(Number(state[h.id].history?.count)||0),0);$('badge').textContent=unread;$('badge').hidden=!unread;
 if (showNativeFallback()) return;
 if(['tasks','queue','history'].includes(tab))renderJobs();if(tab==='notifications')renderNotices();if(tab==='settings')renderResources();if(tab==='detail')renderHost();if(tab==='mpi')renderMPI();
}
function showNativeFallback() {
  const panel = $('host-handoff');
  const view = {tasks:'work',queue:'work',history:'work',mpi:'mpi',notifications:'notifications'}[tab];
  const station = activeHost && state[activeHost.id];
  const useNative = Boolean(view && station && (tab === 'notifications'
    ? !station.history && (station.historyError || station.manageInNative)
    : !station.detail && station.detailError));
  if (view) $(view).hidden = useNative;
  panel.hidden = !useNative;
  const handoffKey = useNative && activeHost.id + ':' + Boolean(station.manageInNative || (tab === 'notifications' && station.noticesInNative));
  if (useNative && panel.dataset.key !== handoffKey) {
    panel.dataset.key = handoffKey;
    const reason = station.manageInNative || (tab === 'notifications' && station.noticesInNative)
      ? 'Bạn có thể quản lý trực tiếp bằng ứng dụng của máy.'
      : 'Console chưa nhận được dữ liệu và sẽ tự thử lại. Nếu máy đang hoạt động, bạn có thể mở ứng dụng gốc.';
    panel.innerHTML = `<h2>Ứng dụng gốc ${esc(activeHost.name)}</h2>
      <p>${reason}</p>
      <div class="machine-actions">${webLink(activeHost,'Mở ứng dụng '+activeHost.name)}<button data-install-host="${activeHost.id}">Cách cài lên thiết bị</button></div>`;
  }
  return useNative;
}
const pendingPolls = new Map();
function refreshHost(host) {
  if (pendingPolls.has(host.id)) return pendingPolls.get(host.id);
  const pending = poll(host).catch(error => {
    state[host.id].ok = false;
    state[host.id].reason = error.message;
  }).finally(() => {
    pendingPolls.delete(host.id);
    busy = pendingPolls.size > 0;
    render();
  });
  pendingPolls.set(host.id,pending);
  busy = true;
  return pending;
}
function refresh() {
  if (operating || !navigator.onLine) return Promise.resolve();
  return Promise.allSettled(hosts.map(refreshHost));
}
function schedule() {
  clearInterval(timer);
  if (!document.hidden && navigator.onLine) timer = setInterval(refresh,5000);
}
function resumeUpdates() {
  schedule();
  if (!document.hidden && navigator.onLine) refresh();
  else render();
}
function setScope(id, section){
 activeHost=hosts.find(h=>h.id===id)||null;
 $('machinefilter').value=activeHost?.id||'all';$('notice-host').value=activeHost?.id||'all';
 $('machinefilter').disabled=!!activeHost;$('notice-host').disabled=!!activeHost;
 $('search').value='';select(section || (activeHost?'tasks':'overview'));
}
function select(t){
 setMenu(false);if(t==='new'||t==='folders')t='native';if(t==='resources')t='settings';
 if(t==='overview'&&activeHost)t='detail';if(t==='detail'&&!activeHost)t='overview';
 tab=t;
 $('host-web-action').innerHTML=activeHost ? webLink(activeHost,'Ứng dụng gốc') : '';
 document.querySelectorAll('#nav button').forEach(b=>{const active=b.dataset.tab===(t==='detail'?'overview':t);b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 document.querySelectorAll('[data-scope]').forEach(b=>{const active=b.dataset.scope===(activeHost?.id||'all');b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 $('scope-label').textContent=activeHost?activeHost.name:'Không gian chung';updateNavIndicator();
 for(const id of ['overview','work','notifications','settings','detail','mpi','native'])$(id).hidden=true;
 const menu=menus.find(m=>m[0]===t);$('heading').innerHTML=icon(menu?.[1]||'home')+esc((activeHost?activeHost.name+' · ':'')+(t==='detail'?'Tổng quan máy chủ':menu?.[2]||'Tổng quan'));
 if(['tasks','queue','history'].includes(t)){$('work').hidden=false;$('jobfilter').value=t==='queue'?'queued':t==='history'?'finished':'all';renderJobs()}
 else {$(t).hidden=false;if(t==='notifications')renderNotices();if(t==='settings')renderResources();if(t==='detail')renderHost();if(t==='mpi')renderMPI();if(t==='native')renderNative()}
 if(t!=='native'){$('frame').hidden=true;$('frame').removeAttribute('src')}
 const changedHost = new URL(location.href).searchParams.get('may') !== (activeHost?.id || null);
 const method = !restoringView && changedHost ? 'pushState' : 'replaceState';
 history[method]({...history.state,dftView:{scope:activeHost?.id||'all',tab:t}},'',appURL(activeHost,t));
 render();
}
function renderHost(){
  if (!activeHost) return;
  const host = activeHost;
  $('host-summary').innerHTML = machine(host) + `<section class="panel detail-actions"><h2>Quản lý ${esc(host.name)}</h2>
    <div class="host-shortcuts">
    ${[['tasks','layers','Quản lý tác vụ'],['queue','queue','Hàng đợi'],['mpi','cpu','Tiến trình MPI'],['notifications','bell','Thông báo'],['native','external','Giao diện gốc']].map(([tab,key,label]) => `<button data-tab="${tab}">${icon(key)}${label}</button>`).join('')}
    </div></section>`;
}
function openHost(id){setScope(id)}
function renderNative(attemptEmbed = false) {
  const frame = $('frame');
  const embed = activeHost && (activeHost.webMode !== 'direct' || attemptEmbed);
  frame.hidden = !embed;
  $('reload-native').hidden = !embed;
  $('native-title').textContent = activeHost ? 'Web quản lý · ' + activeHost.name : 'Web quản lý của từng máy';
  $('native-hint').textContent = embed ? 'Nếu khung trống, chọn “Ứng dụng gốc” để mở trực tiếp trên máy.' : '';
  $('native-chooser').innerHTML = (activeHost ? (embed ? [] : [activeHost]) : hosts).map(host =>
    `<article class="native-card"><div class="native-identity">${host.image ? `<img src="${esc(host.image)}" alt="">` : icon('server')}
      <div><h3>${esc(host.name)}</h3><p>${esc(new URL(host.url).host)}</p></div></div>
      ${host.webMode === 'direct' ? '<p>Máy chủ hiện chặn hiển thị web trong khung. Mở trực tiếp để sử dụng đầy đủ chức năng.</p>' : ''}
      <div class="machine-actions">${webLink(host,'Mở ứng dụng '+host.name)}<button data-embed="${host.id}">Xem trong Console</button><button data-install-host="${host.id}">Cách cài lên thiết bị</button></div></article>`
  ).join('');
  if (embed) {
    frame.title = 'Web quản lý ' + activeHost.name;
    if (frame.getAttribute('src') !== activeHost.url + '/') frame.src = activeHost.url + '/';
  } else frame.removeAttribute('src');
}
$('reload-native').onclick=()=>{if(activeHost)$('frame').src=activeHost.url+'/'};
function renderMPI(){
 const chosen=chosenHosts(),rows=chosen.flatMap(h=>(state[h.id].detail?.mpi||[]).map(m=>({h,m})));
 $('mpi-count').textContent=rows.length+' tiến trình / nhóm MPI';
 $('mpi-hint').textContent=chosen.map(h=>h.name+': '+(state[h.id].ok&&state[h.id].detail?'Dữ liệu trực tiếp':state[h.id].reason||'Chưa có API chi tiết')).join(' · ');
 $('mpi-table').innerHTML='<table><thead><tr><th>Máy / tác vụ</th><th>PID</th><th>MPI ranks</th><th>Lệnh / thư mục</th><th>Thời gian</th><th>Điều khiển tác vụ</th></tr></thead><tbody>'+rows.map(({h,m})=>{
 const job=state[h.id].detail?.jobs?.find(j=>String(j.id)===String(m.job_id));
 return '<tr><td>'+esc(h.name)+' / '+esc(m.job_id??'—')+'</td><td>'+esc(m.pid??m.pids?.join?.(', ')??'—')+'</td><td>'+fmt(m.ranks)+'</td><td>'+esc(m.command||job?.command||'—')+'<div class="path">'+esc(m.directory||job?.directory||'')+'</div></td><td>'+elapsed(m.elapsed??job?.elapsed)+'</td><td>'+(job&&job.state==='running'?'<button data-action="cancel" data-host="'+esc(h.id)+'" data-id="'+esc(job.id)+'" '+(!state[h.id].ok||operating?'disabled':'')+'>Dừng tác vụ #'+esc(job.id)+'</button>':'Chưa có tác vụ điều khiển tương ứng')+'</td></tr>'
 }).join('')+(rows.length?'':'<tr><td colspan="6">Không có dữ liệu MPI từ máy đang chọn.</td></tr>')+'</tbody></table>';
}
function renderJobs(){let rows=[],chosen=chosenHosts().filter(h=>$('machinefilter').value==='all'||$('machinefilter').value===h.id),f=$('jobfilter').value,q=$('search').value.toLowerCase();for(let h of chosen){let s=state[h.id];for(let j of s.detail?.jobs||[]){if(f!=='all'&&j.state!==f)continue;if(q&&!JSON.stringify(j).toLowerCase().includes(q))continue;rows.push({h,j,s})}}$('workhint').innerHTML=chosen.map(h=>state[h.id].detail?esc(h.name)+' · Dữ liệu trực tiếp':webLink(h,'Ứng dụng gốc '+h.name)).join('　·　');let label={running:'Đang chạy',queued:'Đang chờ',held:'Tạm giữ',hold_review:'Cần kiểm tra',finished:'Kết thúc'};let btn=(h,j,a,l)=>`<button data-action="${a}" data-host="${h.id}" data-id="${esc(j.id)}" ${!state[h.id].ok||operating||state[h.id].detail?.queue_error?'disabled':''}>${l}</button>`;$('jobtable').innerHTML='<table><thead><tr><th>Máy / ID</th><th>Tác vụ</th><th>Trạng thái</th><th>Thời gian</th><th>Thao tác</th></tr></thead><tbody>'+rows.map(({h,j})=>`<tr><td>${esc(h.name)}: ${esc(j.id)}</td><td>${esc(j.command)}<div class="path">${esc(j.directory)}</div></td><td>${label[j.state]||esc(j.state)}${j.state==='finished'?' · '+(j.code===0?'OK':j.code===null?'—':'Lỗi '+esc(j.code)):''}</td><td>${elapsed(j.elapsed)}</td><td>${j.state==='running'?btn(h,j,'cancel','Dừng'):j.state==='queued'?btn(h,j,'hold','Tạm giữ')+btn(h,j,'up','↑')+btn(h,j,'down','↓')+btn(h,j,'swap','Hoán đổi')+btn(h,j,'cancel','Xóa'):j.state==='held'?btn(h,j,'resume','Tiếp tục')+btn(h,j,'cancel','Xóa'):j.state==='finished'?btn(h,j,'rerun','Chạy lại')+btn(h,j,'cancel','Xóa'):btn(h,j,'cancel','Xóa bản ghi')}${j.directory?btn(h,j,'copy','Copy đường dẫn'):''}</td></tr>`).join('')+(rows.length?'':'<tr><td colspan="5">Không có dữ liệu phù hợp.</td></tr>')+'</tbody></table>'}
async function jobAction(b){let h=hosts.find(h=>h.id===b.dataset.host);if(!h||(activeHost&&activeHost.id!==h.id))return;let s=state[h.id],j=s.detail?.jobs?.find(j=>String(j.id)===b.dataset.id),a=b.dataset.action;if(!j||!s.ok||operating)return;if(a==='copy'){try{await navigator.clipboard.writeText(j.directory)}catch{await ui.alert(j.directory)}return}let body={id:j.hold_key||j.id,command:j.command,directory:j.directory,state:j.state,pid:j.pid||'',code:j.code};if(['up','down','swap'].includes(a)){let expected=s.detail.jobs.filter(j=>j.state==='queued').map(j=>j.id),i=expected.indexOf(j.id);if(i<0)return;if(a==='swap'){let other=await ui.ask('ID tác vụ muốn hoán đổi trên '+h.name,{input:true,title:'Hoán đổi hàng đợi'});let target=expected.find(id=>String(id)===other);if(target===undefined||String(target)===String(j.id))return;body={id:j.id,other:target,expected}}else{let position=i+1+(a==='up'?-1:1);if(position<1||position>expected.length)return;body={id:j.id,position,expected};a='reorder'}}if(!await ui.ask(`${b.textContent} tác vụ ${esc(h.name)}:${j.id}?`))return;operating=true;renderJobs();try{await control(h,a,body)}catch(e){if(refused(e))await ui.ask('Máy xử lý thao tác này trong ứng dụng gốc.',{info:true,host:h,title:h.name});else await ui.alert('Chưa xác nhận thao tác: '+e.message+' — kiểm tra trạng thái tác vụ trước khi thử lại.')}finally{await pendingPolls.get(h.id);operating=false;await refreshHost(h);renderJobs()}}
function renderNotices(){const f=$('notice-filter').value;$('notices').innerHTML=chosenHosts().filter(h=>$('notice-host').value==='all'||$('notice-host').value===h.id).map(h=>{let s=state[h.id],x=s.history;const link=`<button data-open-native="${esc(h.id)}">Giao diện máy chủ</button><a href="${esc(h.url)}" target="_blank" rel="noopener noreferrer">Cấp quyền Web Push ↗</a>`;if(!x)return `<div class="notice-group"><h3>${esc(h.name)}</h3><p>Chưa lấy được lịch sử: ${esc(s.historyError||s.reason||'chưa có dữ liệu')}. ${link}</p></div>`;let items=Array.isArray(x.history)?x.history:[], visible=items.filter(i=>f==='all'||(f==='read'?i.read:!i.read));return `<div class="notice-group"><div class="notice-head"><h3>${esc(h.name)} · ${Number(x.count)||0} chưa đọc</h3>${link}</div><div class="filter"><button data-push="read" data-host="${h.id}">Đọc tất cả</button><button data-push="clear" data-host="${h.id}">Xóa tất cả</button></div>${visible.map(i=>`<div class="notice-card ${i.read?'':'unread'}"><b>${Number(i.code)===0&&i.code!==null?'Hoàn thành':'Tác vụ kết thúc'} · #${esc(i.id)}</b><div>${esc(i.command||i.title||i.body||'')}</div><small>${esc(i.directory||'')}</small><small>${esc(i.time||i.created||'')} · ${i.read?'Đã đọc':'Chưa đọc'}</small>${!i.read&&Number.isInteger(i.history_id)?`<button data-push="read" data-history="${i.history_id}" data-host="${h.id}">Đánh dấu đã đọc</button>`:''}</div>`).join('')||'<p class="muted">Không có thông báo phù hợp.</p>'}</div>`}).join('')}
function renderResources(){
let live=chosenHosts().filter(h=>state[h.id].ok).map(h=>state[h.id].data),sum=f=>live.length&&live.every(d=>n(f(d))!==null)?live.reduce((a,d)=>a+f(d),0):null,w=sum(d=>d.threads),cpu=w?sum(d=>n(d.cpu)===null?null:d.cpu*d.threads):null,used=sum(d=>d.ram?.used),ram=sum(d=>d.ram?.total);$('resources').innerHTML='<h2>Tài nguyên hệ thống</h2><p>CPU tổng hợp: '+fmt(cpu===null?null:cpu/w,'%')+' · RAM: '+fmt(used,' GiB')+' / '+fmt(ram,' GiB')+'</p>'+chosenHosts().map(h=>{let d=state[h.id].data||{};return `<p style="margin:12px 0"><b>${esc(h.name)}</b> · CPU ${fmt(d.cpu,'%')} · RAM ${fmt(d.ram?.used,' GiB')}/${fmt(d.ram?.total,' GiB')} · Nhiệt độ ${fmt(d.cpu_temperature?.celsius,' °C')} · Ổ đĩa còn ${fmt(n(d.disk?.available_bytes)===null?null:d.disk.available_bytes/1073741824,' GiB')} · MPI ${fmt(d.mpi_ranks)} · Hoàn thành ${fmt(d.counts?.success)} · Lỗi ${fmt(d.counts?.failed)} · Mã giao diện ${esc(d.ui_version||'—')}<br>API chi tiết: ${state[h.id].detail?'OK':esc(state[h.id].detailError||state[h.id].reason||'—')} · Thông báo: ${state[h.id].history?'OK':esc(state[h.id].historyError||'—')}</p>`}).join('')}
document.addEventListener('click', async event => {
  const link = event.target.closest('a[data-app-host]');
  if (link && event.button === 0 && !event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    setScope(link.dataset.appHost);
    return;
  }
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.installHost) {
    const host = hosts.find(item => item.id === button.dataset.installHost);
    if (host) showInstallHelp(host);
    return;
  }
  if (button.dataset.metric) {
    const name = button.closest('.machine').getAttribute('aria-label');
    const label = button.querySelector('.metric-label').textContent;
    await ui.ask(button.dataset.description,{info:true,title:name+' · '+label});
    return;
  }
  if (button.dataset.detail) setScope(button.dataset.detail,'detail');
  if (button.dataset.embed) {
    setScope(button.dataset.embed,'native');
    renderNative(true);
  }
  if (button.dataset.list) {
    setScope(button.dataset.host,button.dataset.list);
    if(button.dataset.list==='tasks') {
      $('jobfilter').value='running';
      renderJobs();
    }
  }
});
document.addEventListener('click',async e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.scope){setScope(b.dataset.scope);return}if(b.dataset.openNative){setScope(b.dataset.openNative,'native');return}if(b.dataset.tab)select(b.dataset.tab);if(b.dataset.open)openHost(b.dataset.open);if(b.dataset.action)await jobAction(b);if(b.dataset.push){let h=hosts.find(h=>h.id===b.dataset.host),x=state[h.id].history;if(!state[h.id].ok||!x||operating||(activeHost&&activeHost.id!==h.id))return;if(!b.dataset.history&&!await ui.ask(b.textContent+' trên '+h.name+'?'))return;let through=Math.max(0,...(x.history||[]).map(i=>Number(i.history_id)||0));if(!Number.isInteger(through)){await ui.alert('Không xác định được mốc thông báo. Hãy tải lại dữ liệu trước khi thử lại.');return}operating=true;try{safelyApplyHistory(h,await control(h,'push/'+b.dataset.push,b.dataset.history?{history:true,history_id:Number(b.dataset.history)}:{history:true,through_id:through}))}catch(e){if(refused(e))await ui.ask('Mở ứng dụng của máy để quản lý thông báo.',{info:true,host:h,title:h.name});else await ui.alert(e.message)}finally{await pendingPolls.get(h.id);operating=false;await refreshHost(h)}}});for(let id of ['machinefilter','jobfilter','search'])$(id).addEventListener(id==='search'?'input':'change',renderJobs);$('notice-filter').onchange=renderNotices;$('notice-host').onchange=renderNotices;
function setArt(off){document.body.classList.toggle('art-off',off);$('art-toggle').innerHTML=icon(off?'grid':'server');$('art-toggle').setAttribute('aria-label',off?'Hiện ảnh máy chủ':'Ẩn ảnh máy chủ');$('art-toggle').title=off?'Hiện ảnh máy chủ':'Ẩn ảnh máy chủ';$('art-toggle').setAttribute('aria-pressed',String(off));store.set('ui:art-off',off);DFTSync.change('artOff',off)}
setArt(store.get('ui:art-off')??matchMedia('(max-width:1100px)').matches);$('art-toggle').onclick=()=>setArt(!document.body.classList.contains('art-off'));
// One navigation state for desktop rail and mobile drawer.
const mobileNav = matchMedia('(max-width:1100px)');
const chevron = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 7-5 5 5 5"/></svg>';
let menuReturnFocus = null;
function updateNavIndicator(){
  const active = $('nav').querySelector('.active');
  $('nav').style.setProperty('--active-y', (active?.offsetTop || 0) + 'px');
  $('nav').style.setProperty('--active-opacity', active ? '1' : '0');
}
function syncNavigation(){
  const mobile = mobileNav.matches, open = document.body.classList.contains('menu-open');
  const collapsed = document.body.classList.contains('rail-collapsed');
  $('sidebar').inert = mobile && !open;
  document.querySelector('main').inert = mobile && open;
  document.querySelector('header').inert = mobile && open;
  $('menu-toggle').setAttribute('aria-expanded', String(mobile && open));
  const label = mobile ? 'Đóng menu' : collapsed ? 'Mở rộng menu' : 'Thu gọn menu';
  $('rail-toggle').innerHTML = mobile ? '<span aria-hidden="true">✕</span>' : chevron;
  $('rail-toggle').setAttribute('aria-label', label);
  $('rail-toggle').setAttribute('title', label);
  $('rail-toggle').setAttribute('aria-expanded', String(mobile ? open : !collapsed));
  updateNavIndicator();
}
function setMenu(open){
  const wasOpen = document.body.classList.contains('menu-open');
  open = !!open && mobileNav.matches;
  if(open && !wasOpen) menuReturnFocus = document.activeElement;
  document.body.classList.toggle('menu-open', open);
  syncNavigation();
  if(open && !wasOpen) $('rail-toggle').focus();
  else if(!open && wasOpen && mobileNav.matches) (menuReturnFocus || $('menu-toggle')).focus();
}
$('menu-toggle').onclick = () => setMenu(!document.body.classList.contains('menu-open'));
$('shade').onclick = () => setMenu(false);
$('sidebar').addEventListener('keydown', e => {
  if(e.key !== 'Tab' || !mobileNav.matches || !document.body.classList.contains('menu-open')) return;
  const buttons = [...$('sidebar').querySelectorAll('button')], first = buttons[0], last = buttons.at(-1);
  if(e.shiftKey && document.activeElement === first){e.preventDefault();last.focus()}
  else if(!e.shiftKey && document.activeElement === last){e.preventDefault();first.focus()}
});
document.addEventListener('keydown', e => {if(e.key === 'Escape') setMenu(false)});
mobileNav.addEventListener('change', () => setMenu(false));
function setRail(collapsed){
  document.body.classList.toggle('rail-collapsed', !!collapsed);
  store.set('ui:rail-collapsed', !!collapsed);DFTSync.change('railCollapsed',!!collapsed);
  syncNavigation();
}
$('rail-toggle').onclick = () => mobileNav.matches ? setMenu(false) : setRail(!document.body.classList.contains('rail-collapsed'));
setRail(store.get('ui:rail-collapsed') ?? false);

globalThis.DFTCanReload = () => !operating && (tab!=='native' || $('frame').hidden) && !$('action-dialog').open && ![...document.querySelectorAll('input,textarea')].some(el=>el.value && document.activeElement === el);
if(hosts.length)DFTSync.start({store,request,host:hosts.find(h=>h.id==='pc')||hosts[0],apply:p=>{
  if(typeof p.artOff==='boolean')setArt(p.artOff);
  if(typeof p.railCollapsed==='boolean')setRail(p.railCollapsed);
}});
addEventListener('online',resumeUpdates);addEventListener('offline',resumeUpdates);document.addEventListener('visibilitychange',resumeUpdates);
let restoringView = false;
function restoreView() {
  const params = new URL(location.href).searchParams;
  const saved = !params.has('may') && !params.has('muc') ? history.state?.dftView : null;
  const host = hosts.find(h=>h.id === (params.get('may') || saved?.scope));
  const section = params.get('muc') || saved?.tab;
  const validSection = menus.some(([id]) => id === section) || (host && section === 'detail');
  restoringView = true;
  try { setScope(host?.id,validSection ? section : undefined); }
  finally { restoringView = false; }
}
addEventListener('popstate',restoreView);
addEventListener('pageshow',event=>{if(event.persisted)resumeUpdates()});
const standalone = matchMedia('(display-mode: standalone)');
let installPrompt = null;
function updateInstallButtons(installed = standalone.matches || navigator.standalone === true) {
  document.querySelectorAll('[data-install-console]').forEach(button => {button.hidden = installed;});
}
function showInstallHelp(host) {
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instructions = appleMobile
    ? 'Trong Safari, chọn Chia sẻ → Thêm vào Màn hình chính. Bật “Mở dưới dạng ứng dụng” nếu có, rồi chọn Thêm.'
    : 'Trong menu trình duyệt, chọn “Cài đặt ứng dụng” hoặc “Thêm vào màn hình chính” nếu có.';
  const start = host ? 'Mở địa chỉ '+host.url+' trên thiết bị. ' : '';
  return ui.ask(start+instructions+' Sau đó mở bằng biểu tượng ứng dụng trên thiết bị.',{info:true,title:'Cài '+(host?.name || 'DFT Console')});
}
addEventListener('beforeinstallprompt',event => {event.preventDefault();installPrompt=event;});
addEventListener('appinstalled',() => {installPrompt=null;updateInstallButtons(true);});
standalone.addEventListener('change',() => updateInstallButtons());
for (const button of document.querySelectorAll('[data-install-console]')) {
  button.onclick = async () => {
    const prompt = installPrompt;
    installPrompt = null;
    if (!prompt) return showInstallHelp();
    try {await prompt.prompt();await prompt.userChoice;}
    catch {return showInstallHelp();}
  };
}
updateInstallButtons();
restoreView();
resumeUpdates();
