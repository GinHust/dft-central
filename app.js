
const paths={hourglass:'M5 3h14M5 21h14M7 3v3c0 3 3 4 5 6-2 2-5 3-5 6v3m10 0v-3c0-3-3-4-5-6 2-2 5-3 5-6V3',home:'M3 10l9-7 9 7v11h-7v-7h-4v7H3z',layers:'M12 3 2 8l10 5 10-5-10-5z M2 12l10 5 10-5 M2 16l10 5 10-5',queue:'M4 4h16v5H4z M4 15h16v5H4z M8 6h1 M8 17h1',chart:'M4 20V12h3v8z M10 20V8h3v12z M16 20V3h3v17z',bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4',settings:'M12 2l2 3 4 0 1 4 3 3-3 3-1 4h-4l-2 3-2-3H6l-1-4-3-3 3-3 1-4h4z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6',grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',server:'M3 3h18v7H3z M3 14h18v7H3z M6 6h1 M6 17h1 M11 6h7 M11 17h7',cpu:'M6 6h12v12H6z M9 2v4 M15 2v4 M9 18v4 M15 18v4 M2 9h4 M2 15h4 M18 9h4 M18 15h4 M9 9h6v6H9z',activity:'M2 12h5l3-9 4 18 3-9h5',play:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M10 7l7 5-7 5z',folder:'M3 5h7l2 3h9v12H3z',refresh:'M20 7V2 M20 7h-5 M20 7a9 9 0 1 0 1 10',user:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M6 19v-2l3-2h6l3 2v2',bolt:'M13 2 4 14h7l-1 8 10-12h-8z',external:'M13 3h8v8 M21 3l-9 9 M10 3H3v18h18v-7',clock:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M12 6v6l4 2'};const icon=k=>`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[k]||paths.grid}"/></svg>`;
Object.assign(paths,{atom:'M12 12h.01 M12 2a4 10 0 1 0 0 20 4 10 0 1 0 0-20 M3.34 7a4 10 -60 1 0 17.32 10 4 10 -60 1 0-17.32-10 M3.34 17a4 10 60 1 0 17.32-10 4 10 60 1 0-17.32 10',key:'M8 14a5 5 0 1 1 4 4l-2 2H7v2H4v-3l4-5z M15 8h.01',shield:'M12 2 21 6v6c0 5-3 8-9 10-6-2-9-5-9-10V6z M8 12l3 3 5-6',trash:'M4 7h16 M9 7V4h6v3 M6 7l1 14h10l1-14 M10 11v6 M14 11v6',check:'M4 12l5 5L20 6',plus:'M12 4v16 M4 12h16',chevron:'M9 5l7 7-7 7',power:'M12 2v10 M5 6a9 9 0 1 0 14 0'});
const $=id=>document.getElementById(id);const store={get:k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}}};const n=x=>typeof x==='number'&&Number.isFinite(x)?x:null;const fmt=(x,s='')=>n(x)===null?'—':Math.round(x*10)/10+s;const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));let state=Object.fromEntries(hosts.map(h=>[h.id,{data:store.get('snapshot:'+h.id),ok:false,detail:null,history:null,reason:'Chưa kết nối'} ]));let tab='overview',busy=false,operating=false,timer;const menus=[['overview','home','Tổng quan'],['tasks','layers','Quản lý tác vụ'],['queue','queue','Hàng đợi (TSP)'],['history','chart','Lịch sử tính toán'],['mpi','cpu','Tiến trình MPI'],['view','atom','View'],['notifications','bell','Thông báo'],['settings','settings','Cài đặt']];$('nav').innerHTML=menus.map(([id,k,t])=>`<button data-tab="${id}" title="${t}" aria-label="${t}">${icon(k)}<span class="nav-label">${t}</span></button>`).join('');$('header-home').innerHTML=icon('home');$('bell').innerHTML=icon('bell')+'<span id="badge" hidden></span>';$('header-refresh').innerHTML=icon('refresh');$('user').innerHTML=icon('settings');
const isIPad = /iPad/i.test(navigator.userAgent) || (/Mac/i.test(navigator.platform) && navigator.maxTouchPoints > 1);
if (isIPad || /iPhone|iPod/.test(navigator.userAgent)) {
  document.documentElement.classList.add('apple-touch');
  const viewport = document.querySelector('meta[name="viewport"]');
  viewport.content += ',minimum-scale=1,maximum-scale=1,user-scalable=no';
  const stopZoom = event => {if (event.cancelable) event.preventDefault();};
  for (const type of ['gesturestart','gesturechange']) document.addEventListener(type,stopZoom,{passive:false});
  document.addEventListener('touchmove',event=>{if(event.touches.length>1)stopZoom(event)},{passive:false});
}
const jobViews = ['tasks','queue','history'];
const workViews = [...jobViews,'mpi'];
let workHost = null; // A null scope shows all monitors. Actions always name a specific host.
const visibleHosts = () => (workHost ? [workHost] : hosts).filter(host=>host.consoleAllowed!==false);
const includesHost = host => !!host && (!workHost || workHost === host);
$('work-hosts').innerHTML = [{id:'',name:'Toàn hệ thống'},...hosts].map(host => {
  const id = host.id ? 'tab-'+host.id : 'system-scope';
  return `<button role="tab" type="button" id="${esc(id)}" data-work-host="${esc(host.id)}">${icon(host.id ? 'server' : 'grid')}${esc(host.name)}</button>`;
}).join('');
Object.assign(paths,{
  check:'M5 12l4 4L19 6', failed:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M8.5 8.5l7 7m0-7-7 7',
  pause:'M9 5v14 M15 5v14',review:'m12 3 10 18H2L12 3z M12 9v5m0 3v.1',
  lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  offline:'m3 3 18 18M2 9c1.2-1.1 2.5-2 4-2.7m4.2-1.2A17 17 0 0 1 22 9M5 13a10 10 0 0 1 6-2.6m4 .4a10 10 0 0 1 4 2.2M9 17a5 5 0 0 1 6 0m-3 3h.01',
  online:'M2 9a16 16 0 0 1 20 0 M5 13a11 11 0 0 1 14 0 M8.5 17a6 6 0 0 1 7 0 M12 20h.01',
  mail:'M3 5h18v14H3z M3 6l9 7 9-7',opened:'M3 10l9-7 9 7v11H3z M3 10l9 6 9-6',
  archive:'M3 4h18v5H3z M5 9v12h14V9 M10 13h4',info:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M12 11v6m0-10v.1',
  up:'M12 20V4m-7 7 7-7 7 7',down:'M12 4v16m-7-7 7 7 7-7',
  swap:'M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4',copy:'M8 8h12v13H8zM16 8V3H3v13h5',stop:'M6 6h12v12H6z',
  trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'
});
const statusIcons = {running:'play',queued:'hourglass',held:'pause',hold_review:'review',success:'check',failed:'failed',
  finished:'archive',online:'online',offline:'offline',denied:'lock',loading:'refresh',cached:'clock',unread:'mail',read:'opened',info:'info'};
function statusBadge(type,label,extra='') {
  const kind = Object.hasOwn(statusIcons,type) ? type : 'info';
  return `<span class="status-chip ${extra}" data-status="${kind}">${icon(statusIcons[kind])}<span>${esc(label)}</span></span>`;
}
function resultKind(code) {
  if (code == null || code === '') return 'finished';
  return Number(code) === 0 ? 'success' : 'failed';
}
function connectionKind(station) {
  return station.ok ? 'online' : station.manageInNative ? 'denied' : station.reason === 'Chưa kết nối' ? 'loading' : 'offline';
}
$('clear-history').insertAdjacentHTML('afterbegin',icon('trash'));
$('history-menu').querySelector('summary').insertAdjacentHTML('afterbegin',icon('trash'));
const ui={ask(message,{input=false,info=false,host=null,title='Xác nhận thao tác',confirmText='Xác nhận'}={}){return new Promise(resolve=>{const dialog=$('action-dialog');$('dialog-title').textContent=title;$('dialog-message').textContent=message;$('dialog-native').innerHTML=host?hostNameLink(host):'';$('dialog-label').hidden=!input;$('dialog-input').value='';$('dialog-cancel').hidden=info;$('dialog-confirm').textContent=info?'Đã hiểu':confirmText;dialog.returnValue='cancel';dialog.addEventListener('close',()=>resolve(dialog.returnValue==='confirm'?(input?$('dialog-input').value.trim():true):false),{once:true});dialog.showModal();(input?$('dialog-input'):info?$('dialog-confirm'):$('dialog-cancel')).focus()})},alert(message){return this.ask(message,{info:true,title:'Thông tin'})}};
$('dialog-input').addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.isComposing || !$('action-dialog').open || $('dialog-label').hidden) return;
  event.preventDefault();
  $('dialog-confirm').click();
});

function elapsed(x){let z=Number(x);if(x===null||x===undefined||x===''||!Number.isFinite(z))return esc(x||'—');return [Math.floor(z/3600),Math.floor(z%3600/60),Math.floor(z%60)].map(v=>String(v).padStart(2,'0')).join(':')}
function hostNameLink(host) {
  return `<a class="host-title" href="${esc(host.url)}/" aria-label="Mở ứng dụng ${esc(host.name)}" rel="noreferrer">${esc(host.name)} ${icon('external')}</a>`;
}
const previousMarkup = new WeakMap();
function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}
function patchElement(current, next) {
  for (const attr of current.getAttributeNames()) {
    if (!next.hasAttribute(attr)) current.removeAttribute(attr);
  }
  for (const attr of next.attributes) {
    if (current.getAttribute(attr.name) !== attr.value) current.setAttribute(attr.name,attr.value);
  }
  patchChildren(current,next);
}
// Keep focused controls, SVG elements and text nodes attached across readings.
function patchChildren(target, source) {
  let current = target.firstChild;
  for (const next of [...source.childNodes]) {
    const following = current?.nextSibling;
    if (!current) target.append(next);
    else if (!current.isEqualNode(next)) {
      if (current.nodeName !== next.nodeName || current.namespaceURI !== next.namespaceURI ||
          (current.nodeType === 1 && current.dataset?.machine !== next.dataset?.machine)) {
        current.replaceWith(next);
      } else if (current.nodeType === Node.TEXT_NODE) {
        current.data = next.data;
      } else if (current.nodeType === Node.ELEMENT_NODE) {
        patchElement(current,next);
      }
    }
    current = following;
  }
  while (current) {
    const following = current.nextSibling;
    current.remove();
    current = following;
  }
}
function patchMarkup(node, markup) {
  if (previousMarkup.get(node) === markup) return;
  const template = document.createElement('template');
  template.innerHTML = markup;
  patchChildren(node,template.content);
  previousMarkup.set(node,markup);
}
function folderLabel(directory) {
  if (typeof directory !== 'string') return '';
  const path = directory.trim().replaceAll('\\','/').replace(/\/+$/,'')
    .replace(/^(?:(?:[A-Za-z]:)?\/(?:home|Users)\/[^/]+|\/root|~)(?:\/|$)/,'');
  const parts = path.split('/');
  const label = /^(?:\/|[A-Za-z]:)/.test(path) || parts.includes('..') ? parts.at(-1) : parts.filter(p=>p && p!=='.').join('/');
  return label === '..' || label === '.' ? '' : label.replace(/[\x00-\x1f\x7f]/g,' ');
}
function jobRow(host, stateKey, job, count) {
  const snapshot = state[host.id];
  const running = stateKey === 'running';
  const label = running ? 'Đang chạy' : 'Đang chờ';
  const folder = count > 0 ? snapshot.data?.folders?.[stateKey] : null;
  const reported = typeof folder === 'string' && !!folder;
  const fresh = snapshot.ok && !snapshot.data?.queue_error && (snapshot.detail || reported);
  const canOpen = snapshot.ok && (snapshot.detail || snapshot.data?.shared_work) && !snapshot.data?.queue_error && count > 0;
  const title = job?.source==='process' ? job.command+(folderLabel(job.directory)?' · '+folderLabel(job.directory):'') :
    reported ? folder : job && (folderLabel(job.directory) || job.command || 'Tác vụ #' + job.id);
  const badge = `<span class="job-icon">${icon(running ? 'play' : 'hourglass')}</span>`;
  const heading = `<span class="job-label">${label}</span><b class="job-count">${fmt(count)}</b>`;
  const head = running && count > 0
    ? `<a class="job-heading" href="${esc(host.url)}/" rel="noreferrer" aria-label="Xem tác vụ đang chạy trên web ${esc(host.name)}">${heading}<span class="job-arrow" aria-hidden="true">›</span></a>`
    : !running && canOpen
    ? `<button type="button" class="job-heading" data-job-list="${stateKey}" data-host="${esc(host.id)}" aria-label="Xem tác vụ ${label.toLowerCase()} của ${esc(host.name)}">${heading}<span class="job-arrow" aria-hidden="true">›</span></button>`
    : `<span class="job-heading">${heading}</span>`;
  const time = running && job?.elapsed != null && job.elapsed !== ''
    ? `<span class="time">${icon('clock')}${elapsed(job.elapsed)}</span>` : '';
  const folderLine = title
    ? `<div class="job-name" title="${esc(title)}"${title.length > 80 ? ' tabindex="0"' : ''}>${esc(title).replaceAll('/','/<wbr>')}</div>`
    : count > 0 ? '<div class="job-name missing-folder">Máy chưa gửi tên thư mục</div>' : '';
  return `<div class="job-row ${stateKey}">${badge}<div class="job-body"><div class="job-top">${head}${time}</div>
    ${folderLine}${title && !fresh ? '<span class="last-job">Ghi nhận gần nhất</span>' : ''}</div></div>`;
}
function machine(host) {
  const snapshot = state[host.id];
  const data = snapshot.data;
  const counts = data?.queue_error ? {} : data?.counts || {};
  const status = snapshot.ok ? 'Trực tuyến' : snapshot.manageInNative ? 'Máy chưa chia sẻ số liệu'
    : snapshot.reason === 'Chưa kết nối' ? 'Đang đọc số liệu' : 'Chưa nhận được số liệu';
  const cached = data && (!snapshot.ok || snapshot.partialReadings);
  const signal = statusBadge(connectionKind(snapshot),status,'pill');
  const note = cached ? 'Số liệu đã lưu' : '';
  const portrait = `<span class="host-symbol">${icon('server')}${host.image ? `<img class="tower" src="${esc(host.image)}" alt="">` : ''}</span>`;
  const noticesOn = store.get('ui:notice-host:'+host.id) !== false;
  const noticeButton = `<button type="button" class="overview-notice-toggle" data-overview-notice="${esc(host.id)}" aria-pressed="${noticesOn}" aria-label="${noticesOn ? 'Tắt' : 'Bật'} thông báo từ ${esc(host.name)}" title="${noticesOn ? 'Tắt' : 'Bật'} thông báo từ ${esc(host.name)}">${icon('bell')}</button>`;
  const header = `<div class="hardware">${portrait}<h3>${hostNameLink(host)}</h3>${noticeButton}
    ${signal}<span class="sample-note"${note ? '' : ' hidden'}>${esc(note)}</span></div>`;
  return `<article class="machine${data ? '' : ' no-sample'}" data-machine="${host.id}" aria-label="${esc(host.name)}">${header}
    ${data ? `<div class="job-tile">${jobRow(host,'running',snapshot.activity,counts.running)}${jobRow(host,'queued',snapshot.nextQueued,counts.queued)}</div>
    ${DFTTelemetry.render(data,cached)}` : ''}</article>`;
}
// Only cache explicit access denials for reads. Each endpoint has its own permissions.
const deniedReads = new Map();
const legacyFirst = new Set();
async function refreshAccess(host) {
  if (!host) return;
  // Let reads made with the previous identity settle before clearing their denial cache.
  await Promise.allSettled([pendingPolls.get(host.id),pendingNotices.get(host.id)]);
  legacyFirst.delete(host.id);
  for (const key of deniedReads.keys()) if (key.startsWith(host.id+'/')) deniedReads.delete(key);
  state[host.id].nextManagedRead = state[host.id].nextRetry = state[host.id].nextNotices = 0;
  if (!document.hidden) refresh();
}
addEventListener('storage',event=>refreshAccess(hosts.find(item=>event.key==='token:'+item.id)));
addEventListener('dft-browser-change',event=>{
  tailnetRoutes.delete(event.detail);
  refreshAccess(hosts.find(item=>item.id===event.detail));
});
async function fetchHost(host,origin,path,body,timeoutMs=8000) {
  const signed = origin === host.url && path !== '/api/central-overview-push' && path !== '/api/central-gate';
  const browserKey = signed ? DFTBrowser.credential(host) : null;
  const legacy = signed && !host.consoleLocked && path !== '/api/central-preferences' ? store.get('token:'+host.id) : null;
  const useLegacy = legacy && legacyFirst.has(host.id);
  const primary = useLegacy ? legacy : browserKey || legacy;
  const other = useLegacy ? browserKey : legacy;
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),timeoutMs);
  const send = token=>fetch(origin+path,{
    method:body?'POST':'GET',credentials:'omit',redirect:'error',
    headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined,cache:'no-store',signal:controller.signal
  });
  try {
    let result = await send(primary);
    const read = !body || (path==='/api/central-control' && body.action==='push/status');
    if (result.status===401 && read && other && other!==primary) {
      result = await send(other);
      if (result.ok) {
        if (other === legacy) legacyFirst.add(host.id);
        else legacyFirst.delete(host.id);
      }
    }
    if (result.ok) return await result.json();
    if (refused(result)) {
      const error = Object.assign(Error('Thao tác này nằm trong ứng dụng của máy'),{status:result.status});
      throw error;
    }
    let message = 'HTTP '+result.status;
    try {message = (await result.json()).error || message} catch {}
    throw Object.assign(Error(message),{status:result.status});
  } finally {clearTimeout(timeout)}
}
const tailnetRoutes = new Map();
function confirmTailnet(host,route) {
  if (route.active) return Promise.resolve(true);
  if (route.probe) return route.probe;
  if (Date.now() < route.retryAt) return Promise.resolve(false);
  route.probe = fetchHost(host,host.tailnetOrigin,'/api/central-session',null,3500)
    .then(session=>{
      route.note=session?.mode === 'tailscale' ? '' : 'Monitor chưa xác nhận phiên Tailscale';
      return session?.mode === 'tailscale';
    })
    .catch(error=>{
      const port = new URL(host.tailnetOrigin).port;
      route.note=refused(error) ? 'Monitor chưa nhận diện tài khoản Tailscale ('+error.status+')' : 'Chưa xác minh được kết nối Tailscale qua cổng '+port;
      return false;
    })
    .then(accepted=>{
      route.active = accepted;
      route.retryAt = Date.now()+30000;
      if (accepted) for (const key of deniedReads.keys()) if (key.startsWith(host.id+'/')) deniedReads.delete(key);
      return accepted;
    }).finally(()=>{route.probe=null;});
  return route.probe;
}
async function request(host,path,body) {
  const readonly = !body || (path === '/api/central-control' && body.action === 'push/status');
  const key = host.id + path;
  const denied = !host.consoleLocked && (isIPad || state[host.id].publicView) && readonly && deniedReads.get(key);
  if (denied && Date.now() < denied.until) throw denied.error;
  let route = tailnetRoutes.get(host.id);
  if (!host.consoleLocked && !route && host.tailnetOrigin) {
    route = {active:false,retryAt:0,probe:null};
    tailnetRoutes.set(host.id,route);
  }
  if (host.consoleLocked) route = null;
  const origin = route?.active ? host.tailnetOrigin : host.url;
  try {
    try {return await fetchHost(host,origin,path,body);}
    catch(error) {
      const connectionError = refused(error) || error.name === 'TypeError' || error.name === 'AbortError';
      if (!route || !connectionError) throw error;
      if (origin === host.tailnetOrigin) {
        if (error.status === 403) throw error;
        route.active=false;
        route.retryAt=Date.now()+30000;
        if (readonly) return await fetchHost(host,host.url,path,body);
      } else if (readonly && await confirmTailnet(host,route)) {
        return await fetchHost(host,host.tailnetOrigin,path,body);
      }
      throw error;
    }
  } catch(error) {
    if ((isIPad || state[host.id].publicView) && readonly && refused(error)) deniedReads.set(key,{error,until:Date.now()+30000});
    throw error;
  }
}
async function control(h,action,body){return request(h,'/api/central-control',{action,body})}function refused(error) { return error.status === 401 || error.status === 403; }
function rememberReadings(station, sample, retainPrevious) {
  station.partialReadings = false;
  // Some endpoints omit whole sensors. An explicit null still means unavailable.
  for (const key of ['disk','ram','cpu_temperature','cpu','threads']) {
    if (retainPrevious && !Object.hasOwn(sample,key) && station.data?.[key] != null) {
      sample[key] = station.data[key];
      station.partialReadings = true;
    }
  }
  station.data = sample;
}
function saveReadings(host,station) {
  if (host.consoleAllowed===false) return;
  station.ok = true;
  station.reason = '';
  station.receivedAt = Date.now();
  const serialized = JSON.stringify(station.data);
  if (station.savedSnapshot !== serialized) {
    store.set('snapshot:'+host.id,station.data);
    station.savedSnapshot = serialized;
  }
}

// This feed has no accounts, cookies or credentials. Older monitors can still use the managed APIs.
async function readOverview(host,station) {
  if (Date.now() < station.nextOverview) return null;
  const controller = new AbortController(), timeout = setTimeout(()=>controller.abort(),3500);
  try {
    const wantsList = workViews.includes(tab) && includesHost(host);
    const query = wantsList && station.data?.shared_work === true ? '?work=1' : '';
    const response = await fetch(host.url+'/api/central-overview'+query,{
      credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal
    });
    if (response.ok) {
      const sample = await response.json();
      if (sample?.schema === 'dft-overview-v1') return sample;
    }
    if (query && [401,403,404].includes(response.status)) {
      station.sharedJobs = null;
      station.data = {...station.data,shared_work:false};
      return readOverview(host,station);
    }
    station.nextOverview = Date.now() + (response.status >= 500 ? 5000 : 60000);
  } catch { station.nextOverview = Date.now()+5000; }
  finally { clearTimeout(timeout); }
  return null;
}
function useOverview(host,station,sample) {
  station.detail = station.activity = station.nextQueued = null;
  station.accessStatus = null;
  station.publicView = true;
  const {work,mpi,...summary} = sample;
  station.sharedJobs = !sample.queue_error && sample.shared_work === true && Array.isArray(work) ? work : null;
  station.sharedMpi = sample.shared_work === true && Array.isArray(mpi) ? mpi : null;
  rememberReadings(station,summary,false);
  saveReadings(host,station);
}
async function poll(host) {
  const station = state[host.id];
  const hasSession = DFTBrowser.credential(host) || store.get('token:'+host.id);
  const publicFirst = !station.detail && (!hasSession || station.publicView);
  const overview = publicFirst ? await readOverview(host,station) : null;
  if (overview) {
    useOverview(host,station,overview);
    const wantsTasks = workViews.includes(tab) && includesHost(host);
    // A fresh device first discovers sharing on the lightweight overview.
    // Render the list immediately, even if an optional management probe is slow.
    if (wantsTasks && overview.shared_work && !Object.hasOwn(overview,tab==='mpi'?'mpi':'work')) {
      const listed = await readOverview(host,station);
      if (listed) useOverview(host,station,listed);
    }
    const hasManagedAccess = hasSession || tailnetRoutes.get(host.id)?.active || (station.history && !station.historyError);
    if ((!hasManagedAccess && !wantsTasks) || Date.now() < station.nextManagedRead) return;
    // Keep the gauges live while loading optional task details.
    render(host);
    station.nextManagedRead = Date.now()+30000;
  }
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
    station.sharedJobs = null;
    station.sharedMpi = null;
    if (!detail.queue_error) {
      station.activity = jobs.find(job=>job.state==='running') || null;
      station.nextQueued = jobs.find(job=>job.state==='queued') || null;
      summary.folders = {running:folderLabel(station.activity?.directory),queued:folderLabel(station.nextQueued?.directory)};
    }
    rememberReadings(station,{...summary,counts,mpi_ranks:mpi.reduce((sum,item) => sum+(Number(item.ranks)||0),0)},true);
    station.accessStatus = null;
    station.manageInNative = false;
    station.detailError = '';
  } catch (error) {
    if (overview) {
      station.manageInNative = refused(error);
      station.detailError = error.message;
      return;
    }
    try {
      const summary = await request(host,'/api/central-summary');
      rememberReadings(station,summary,!refused(error));
      if (summary.folders) station.activity = station.nextQueued = null;
      if (!summary.queue_error && summary.counts?.running === 0) {
        station.activity = null;

      }
      if (!summary.queue_error && summary.counts?.queued === 0) station.nextQueued = null;
    } catch (summaryError) {
      station.manageInNative = refused(error) || refused(summaryError);
      station.accessStatus = refused(summaryError) ? summaryError.status : refused(error) ? error.status : null;
      station.detail = null;
      station.detailError = error.message;
      const fallback = !publicFirst && await readOverview(host,station);
      if (fallback) {
        useOverview(host,station,fallback);
        station.nextManagedRead = Date.now()+30000;
        return;
      }
      if (station.manageInNative) {station.activity = null;station.nextQueued = null;}
      station.ok = false;
      station.reason = summaryError.message;
      return;
    }
    station.detail = null;
    station.manageInNative = refused(error);
    station.detailError = error.message;
    if (station.manageInNative) {station.activity = null;station.nextQueued = null;}
  }
  station.publicView = false;
  station.sharedJobs = null;
  station.sharedMpi = null;
  saveReadings(host,station);
}
async function loadReceipts(host) {
  const station = state[host.id];
  const revision = station.noticeRevision || 0;
  try {
    const receipts = await DFTNotice.receipts(host.id);
    if (revision !== (station.noticeRevision || 0)) return;
    station.receipts = receipts;
    if (!station.history) render(host);
  } catch { /* Storage may be unavailable in private browsing. */ }
}
async function pollNotices(host) {
  const station = state[host.id];
  const revision = station.noticeRevision || 0;
  try {
    const result = await control(host,'push/status',{history:true});
    if (revision !== (station.noticeRevision || 0)) return;
    if (!Array.isArray(result.history)) throw Error('Máy chưa cung cấp lịch sử thông báo');
    station.history = result;
    station.historyError = '';
    station.noticesInNative = false;
    void globalThis.DFTDeviceNotices?.received(host,result.history);
  } catch (error) {
    if (revision !== (station.noticeRevision || 0)) return;
    if (refused(error)) station.history = null;
    station.historyError = error.message;
    station.noticesInNative = refused(error);
    await loadReceipts(host);
  }
}

function safelyApplyHistory(h,x){if(x&&Array.isArray(x.history)){const station=state[h.id];station.noticeRevision=(station.noticeRevision||0)+1;station.history=x;render()}}
function renderMachines(changedHost) {
  const shown=hosts.filter(host=>host.consoleAllowed!==false);
  const list = $('machines');
  for (const [index,host] of shown.entries()) {
    const card = list.children[index];
    const sameHost = card?.dataset.machine === host.id;
    if (sameHost && changedHost && changedHost !== host) continue;
    const markup = machine(host);
    if (sameHost && previousMarkup.get(card) === markup) continue;
    const template = document.createElement('template');
    template.innerHTML = markup;
    const next = template.content.firstElementChild;
    if (sameHost) patchElement(card,next);
    else if (card) card.replaceWith(next);
    else list.append(next);
    previousMarkup.set(list.children[index],markup);
  }
  while (list.children.length > shown.length) list.lastElementChild.remove();
}
let badgeTarget = null;
let badgeApplied = null;
let badgeUpdating = false;
function syncAppBadge(count) {
  if (typeof navigator.clearAppBadge !== 'function') return;
  const next = Math.max(0, Math.floor(count));
  if (next === badgeTarget) return;
  badgeTarget = next;
  if (badgeUpdating) return;
  badgeUpdating = true;
  void (async () => {
    try {
      while (badgeApplied !== badgeTarget) {
        const requested = badgeTarget;
        if (requested) {
          if (typeof navigator.setAppBadge !== 'function') return;
          await navigator.setAppBadge(requested);
        } else await navigator.clearAppBadge();
        badgeApplied = requested;
      }
    } catch {
      // A browser may reject badge updates before notification permission is granted.
      badgeTarget = null;
    } finally { badgeUpdating = false; }
  })();
}
function render(changedHost){
 const permitted=hosts.filter(host=>host.consoleAllowed!==false);
 const noticeHosts=permitted.filter(host=>globalThis.DFTDeviceNotices?.enabled(host)!==false);
 const unread=noticeHosts.reduce((sum,host)=>sum+(Number((state[host.id].history || state[host.id].receipts)?.count)||0),0);
 setText($('badge'),String(unread));$('badge').hidden=!unread;
 syncAppBadge(unread);
 if(tab==='notifications')renderNotices();
 if (tab==='overview') renderMachines(changedHost);
 const latest=Math.max(0,...permitted.map(h=>state[h.id].receivedAt||0));
 $('connection-status').hidden = navigator.onLine;
 if (!navigator.onLine) patchMarkup($('connection-status'),statusBadge('offline','Thiết bị mất mạng'));
 setText($('updated'),latest?'Cập nhật '+new Date(latest).toLocaleTimeString('vi-VN'):'Chưa có dữ liệu');$('updated').title=latest?new Date(latest).toLocaleString('vi-VN'):'';
 if(['tasks','queue','history'].includes(tab))renderJobs();if(tab==='settings')renderResources();if(tab==='mpi')renderMPI();
}
globalThis.DFTConsoleRender=render;
const pendingPolls = new Map();
const pendingNotices = new Map();
function refreshNotices(host, scheduled) {
  if (host.consoleAllowed===false) return;
  if (pendingNotices.has(host.id)) return pendingNotices.get(host.id);
  const station = state[host.id];
  if (scheduled && Date.now() < station.nextNotices) return;
  station.nextNotices = Date.now() + (tab === 'notifications' ? 500 : 1500);
  const pending = pollNotices(host).finally(()=>{
    pendingNotices.delete(host.id);
    if (station.historyError) station.nextNotices=Date.now()+(station.noticesInNative ? 30000 : 15000);
    render(host);
  });
  pendingNotices.set(host.id,pending);
  return pending;
}
function refreshHost(host, scheduled=false) {
  if (host.consoleAllowed===false) return;
  if (pendingPolls.has(host.id)) return pendingPolls.get(host.id);
  const station = state[host.id];
  if (scheduled && Date.now() < station.nextRetry) return;
  const pending = poll(host).catch(error => {
    state[host.id].ok = false;
    state[host.id].reason = error.message;
  }).finally(() => {
    pendingPolls.delete(host.id);
    busy = pendingPolls.size > 0;
    station.retryDelay = station.ok ? 0 : Math.min(15000,Math.max(1000,(station.retryDelay || 0)*2));
    station.nextRetry = Date.now()+station.retryDelay;
    render(host);
  });
  pendingPolls.set(host.id,pending);
  busy = true;
  return pending;
}
function refresh(scheduled=false) {
  if (operating || !navigator.onLine || initialMachine) return Promise.resolve();
  globalThis.DFTDeviceNotices?.sync();
  const permitted=hosts.filter(host=>host.consoleAllowed!==false);
  const work = permitted.map(host=>refreshNotices(host,scheduled));
  DFTSync.check();
  work.push(...permitted.map(host=>refreshHost(host,scheduled)));
  return Promise.allSettled(work);
}
$('header-refresh').addEventListener('click', async () => {
  const button=$('header-refresh');
  if (button.disabled) return;
  button.disabled=true;
  button.classList.add('is-refreshing');
  try { await refresh(); }
  finally { button.classList.remove('is-refreshing'); button.disabled=false; }
});
function schedule() {
  clearInterval(timer);
  if (!document.hidden && navigator.onLine && !initialMachine) timer = setInterval(()=>refresh(true),500);
}
function resumeUpdates(event) {
  if (initialMachine) return;
  schedule();
  if (!document.hidden && navigator.onLine) {
    if (event) {
      deniedReads.clear();
      for (const h of hosts) state[h.id].nextOverview = state[h.id].nextManagedRead = 0;
      for (const route of tailnetRoutes.values()) route.retryAt = 0;
    }
    refresh();
  } else render();
}
function select(section, keepFilter = false) {
  setMenu(false);
  const menu = menus.find(([id]) => id === section) || menus[0];
  tab = menu[0];
  document.body.classList.toggle('overview-active',tab === 'overview');
  document.body.classList.toggle('view-active',tab === 'view');

  const work = workViews.includes(tab);
  const scoped = work || tab === 'notifications' || tab === 'settings';
  $('work-hosts').hidden = !scoped;
  $('history-menu').open = false;
  for (const id of ['overview','work','notifications','settings','view']) {
    $(id).hidden = id !== (work ? 'work' : tab);
  }
  if (tab === 'view' && !$('qe-viewer').hasAttribute('src')) $('qe-viewer').src = $('qe-viewer').dataset.src;
  $('work-result').hidden = true;
  if (!keepFilter) $('work-filters').open = false;
  $('work-filters').hidden = !work || tab === 'mpi';
  $('jobfilter').hidden = tab !== 'tasks';
  if (!keepFilter) $('search').value = '';
  if (work) patchMarkup($(tab === 'mpi' ? 'jobtable' : 'mpi-table'),'');
  $('jobtable').hidden = tab === 'mpi';
  $('mpi-count').hidden = $('mpi-table').hidden = tab !== 'mpi';
  if (scoped) {
    const panel = work ? 'host-panel' : tab, id = workHost?.id || '';
    for (const button of $('work-hosts').children) {
      const active = button.dataset.workHost === id;
      button.tabIndex = active ? 0 : -1;
      button.setAttribute('aria-selected',String(active));
      button.setAttribute('aria-controls',panel);
      if (active) $(panel).setAttribute('aria-labelledby',button.id);
    }
    if (tab === 'notifications') {
      for (const host of visibleHosts()) if (!state[host.id].history) void loadReceipts(host);
      setText($('inbox-title'),workHost ? 'Hộp thư '+workHost.name : 'Hộp thư chung');
      globalThis.DFTDeviceNotices?.sync();
      globalThis.DFTDeviceNotices?.render();
    }
  }
  for (const button of $('nav').querySelectorAll('button')) {
    const current = button.dataset.tab === tab;
    button.classList.toggle('active',current);
    if (current) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
  updateNavIndicator();
  $('heading').innerHTML = icon(menu[1]) + esc(menu[2]);
  if (!keepFilter) $('jobfilter').value = 'all';
  const url = new URL(location.href);
  url.searchParams.delete('may');
  if (tab === 'overview') url.searchParams.delete('muc');
  else url.searchParams.set('muc',tab);
  if (scoped && workHost) url.searchParams.set('host',workHost.id);
  else url.searchParams.delete('host');
  history.replaceState({...history.state,dftView:{scope:'all',tab}},'',url);
  render();
  if (jobViews.includes(tab) && !operating && navigator.onLine && !document.hidden) {
    for (const host of visibleHosts()) if (!state[host.id].detail) void refreshHost(host);
  }
}
// Only accepts QE text already available to the caller; no host requests or credentials.
let qeViewerReady = false, pendingQE = null;
function deliverQE() {
  if (!qeViewerReady || !pendingQE) return;
  $('qe-viewer').contentWindow.postMessage(pendingQE,location.origin);
  pendingQE = null;
}
window.addEventListener('message',event=>{
  if (event.origin !== location.origin || event.source !== $('qe-viewer').contentWindow || event.data?.type !== 'QE_VIEW_READY') return;
  qeViewerReady = true;
  deliverQE();
});
globalThis.DFTViewStructure = (text,name='Dữ liệu QE')=>{
  if (typeof text !== 'string') throw new TypeError('Nội dung QE phải là chuỗi.');
  pendingQE = {type:'QE_VIEW_LOAD',text,name:String(name)};
  select('view');
  deliverQE();
};
function chooseWorkHost(id) {
  const chosen = hosts.find(h=>h.id === id);
  if ((id && !chosen) || $('work-hosts').hidden) return;
  workHost = chosen || null;
  select(tab,true);
  dispatchEvent(new Event('dft-scope-change'));
}
$('work-hosts').addEventListener('click', event => {
  const button = event.target.closest('[data-work-host]');
  if (button) chooseWorkHost(button.dataset.workHost);
});
$('work-hosts').addEventListener('keydown', event => {
  const tabs = [...$('work-hosts').children], index = tabs.indexOf(event.target);
  if (index < 0) return;
  const next = {ArrowLeft:(index+tabs.length-1)%tabs.length,ArrowRight:(index+1)%tabs.length,Home:0,End:tabs.length-1}[event.key];
  if (next === undefined) return;
  event.preventDefault();
  chooseWorkHost(tabs[next].dataset.workHost);
  tabs[next].focus();
});
function visibleJobs(host) {
  const station = state[host.id];
  if (!station.ok) return null;
  if (Array.isArray(station.detail?.jobs)) return station.detail.jobs;
  if (station.data?.queue_error || station.detail?.queue_error) return null;
  return station.detail?.jobs ?? (station.publicView ? station.sharedJobs : null);
}
function finishedJobs(host) {
  const station = state[host.id];
  return station.ok && Array.isArray(station.detail?.jobs)
    ? station.detail.jobs.filter(job=>job.state === 'finished' &&
      (job.source==='process' ? !!job.history_key : !station.detail.queue_error)) : [];
}
function updateWorkBar() {
  const chosen = visibleHosts();
  $('reboot-actions').hidden = tab !== 'queue';
  if (tab === 'queue') patchMarkup($('reboot-actions'),chosen.map(host=>{
    const station=state[host.id];
    const scheduled=station.detail?.jobs?.some(job=>job.label==='DFT-REBOOT' && ['running','queued','held'].includes(job.state));
    const ready=station.ok && !!station.detail && !station.detail.queue_error && !operating && !scheduled;
    const label=scheduled ? 'Đã hẹn '+host.name : 'Khởi động lại '+host.name;
    return `<button type="button" data-reboot-host="${esc(host.id)}" ${ready?'':'disabled'} title="${esc(scheduled?'Máy đã có lệnh khởi động lại trong TSP':ready?'Nạp lệnh khởi động lại vào cuối hàng đợi TSP':'Cần kết nối điều khiển máy và đọc được TSP')}">${icon('power')}${esc(label)}</button>`;
  }).join(''));
  $('clear-history').hidden = !workHost;
  $('history-menu').hidden = !!workHost;
  if (workHost) {
    const count = finishedJobs(workHost).length;
    $('clear-history').disabled = operating || !count;
    const readOnly = state[workHost.id].publicView && state[workHost.id].sharedJobs != null;
    $('clear-history').title = readOnly ? 'Mở ứng dụng '+workHost.name+' để quản lý lịch sử.' : count ? `Xóa ${count} tác vụ đã kết thúc trên ${workHost.name}` : 'Chưa có lịch sử có thể xóa trên '+workHost.name;
  } else {
    patchMarkup($('history-targets'),chosen.map(host=>{
      const count = finishedJobs(host).length;
      return `<button type="button" data-clear-host="${esc(host.id)}" ${count && !operating ? '' : 'disabled'}>${icon('server')}${esc(host.name)} <b>${count}</b></button>`;
    }).join(''));
  }
  const notes = chosen.flatMap(host=>{
    const s = state[host.id];
    const rows = tab === 'mpi' ? (s.detail?.mpi || s.sharedMpi) : visibleJobs(host);
    if (s.ok && s.detail && !s.detail.queue_error) return [];
    let label, kind='info';
    if (!s.ok) {
      label = s.reason === 'Chưa kết nối' ? 'Đang kết nối' : 'Chưa liên lạc được với máy';
      kind = connectionKind(s);
    } else if (s.data?.queue_error) {
      label='Monitor chưa đọc được hàng đợi TSP'; kind='hold_review';
    } else if (rows) label='Đang đồng bộ · Chỉ xem';
    else if (s.publicView && !s.data?.shared_work) label='Monitor chưa chia sẻ dữ liệu tác vụ';
    else if (s.data?.shared_work) label='Đang tải danh sách';
    else label='Xem chi tiết trong ứng dụng máy';
    const access = s.ok && !s.detail ? `<button type="button" class="access-link" data-manage-host="${esc(host.id)}">Kích hoạt điều khiển</button>` : '';
    return '<div>'+hostNameLink(host)+' '+statusBadge(kind,label)+' '+access+'</div>';
  });
  $('workhint').hidden = !notes.length;
  patchMarkup($('workhint'),notes.join(''));
}
function jobIdentity(job) {
  return {id:String(job.hold_key || job.id),command:job.command ?? '',directory:job.directory ?? '',state:job.state,pid:String(job.pid ?? ''),code:job.code};
}
$('clear-history').onclick = () => clearJobHistory(workHost);
$('history-targets').onclick = event => {
  const button = event.target.closest('[data-clear-host]');
  if (!button) return;
  $('history-menu').open = false;
  clearJobHistory(hosts.find(h=>h.id === button.dataset.clearHost));
};
async function scheduleReboot(host) {
  if (!host || tab!=='queue' || !includesHost(host) || !state[host.id].detail || !state[host.id].ok || operating) return;
  const confirmed=await ui.ask(`Nạp lệnh khởi động lại ${host.name} vào cuối hàng đợi TSP? Khi đến lượt, máy sẽ khởi động lại sau 15 giây và mọi tiến trình còn chạy trên máy sẽ bị ngắt.`,{title:'Khởi động lại '+host.name});
  if (!confirmed || tab!=='queue' || !includesHost(host) || operating) return;
  operating=true;render();
  try {
    const result=await request(host,'/api/central-reboot',{action:'enqueue'});
    if (result.action!=='enqueue' || !/^\d+$/.test(String(result.id))) throw Error('Monitor chưa xác nhận lệnh khởi động lại.');
    setText($('work-result'),`Đã nạp lệnh khởi động lại ${host.name} vào TSP, mã #${result.id}. Có thể xóa lệnh trong hàng đợi trước khi máy khởi động lại.`);
    $('work-result').hidden=false;
  } catch(error) {await ui.alert(error.message);}
  finally {await pendingPolls.get(host.id);await refreshHost(host);operating=false;render();}
}
$('reboot-actions').addEventListener('click',event=>{
  const button=event.target.closest('[data-reboot-host]');
  if (button && !button.disabled) void scheduleReboot(hosts.find(host=>host.id===button.dataset.rebootHost));
});
async function clearJobHistory(host) {
  if (!includesHost(host) || !workViews.includes(tab) || operating) return;
  const jobs=finishedJobs(host);
  const entries=jobs.filter(job=>job.source!=='process').map(jobIdentity);
  const processKeys=jobs.filter(job=>job.source==='process').map(job=>job.history_key);
  if (!jobs.length || !await ui.ask(`Xóa ${jobs.length} bản ghi tác vụ đã kết thúc trên ${host.name}? Tệp tính toán vẫn được giữ trên máy.`,{title:'Xóa lịch sử tác vụ'})) return;
  if (operating || !includesHost(host) || !workViews.includes(tab)) return;
  operating = true;
  render();
  let confirmed = 0, failure;
  try {
    if (processKeys.length) {
      const result=await request(host,'/api/central-process-history',{keys:processKeys});
      if (result.action!=='remove' || result.deleted!==processKeys.length) throw Error('Monitor chưa xác nhận xóa lịch sử ngoài TSP.');
      confirmed+=result.deleted;
    }
    for (const entry of entries) {
      await executeJob(host,'cancel',entry);
      confirmed++;
    }
  } catch (error) { failure = error; }
  finally {
    await pendingPolls.get(host.id);
    await refreshHost(host);
    operating = false;
    render();
  }
  if (!failure && includesHost(host) && workViews.includes(tab)) {
    setText($('work-result'),`Đã xóa ${confirmed} bản ghi lịch sử trên ${host.name}.`);
    $('work-result').hidden = false;
  }
  if (failure) await ui.ask(`${host.name} đã xác nhận xóa ${confirmed}/${jobs.length} bản ghi. Hãy kiểm tra danh sách trước khi thử lại. ${failure.message}`,{info:true,host,title:'Chưa xóa hết lịch sử'});
}
function renderMPI() {
  updateWorkBar();
  const rows = visibleHosts().flatMap(host=>((state[host.id].detail?.mpi || state[host.id].sharedMpi) || []).map(m=>({host,m})));
  setText($('work-title'),'Nhóm tiến trình');
  setText($('mpi-count'), rows.length+' tiến trình / lệnh MPI');
  const body = rows.map(({host,m}) => {
    const station = state[host.id];
    const job = station.detail?.jobs?.find(j=>String(j.id) === String(m.job_id));
    const cmd = esc(m.command || job?.command || '—'), dir = esc(m.directory || job?.directory || '');
    const action = job?.state === 'running' && job.source !== 'process'
      ? jobButton(host,job,'cancel','Dừng tác vụ #'+esc(job.id)) : '—';
    const waiting = m.kind === 'script';
    const label = waiting ? 'Script có MPI · chưa thấy tiến trình MPI' : station.ok ? 'Đang chạy' : 'Đã lưu';
    return `<tr><td>${sourceName(host)}#${esc(m.job_id ?? '—')}</td><td>${esc(m.pid ?? m.pids?.join?.(', ') ?? '—')}</td><td>${fmt(m.ranks)}</td><td>${cmd}<div class="path">${dir}</div>${statusBadge(waiting ? 'queued' : station.ok ? 'running' : 'cached',label)}</td><td>${elapsed(m.elapsed ?? job?.elapsed)}</td><td>${action}</td></tr>`;
  }).join('');
  patchMarkup($('mpi-table'),'<table><thead><tr><th>Tác vụ</th><th>PID</th><th>MPI ranks</th><th>Lệnh / thư mục</th><th>Thời gian</th><th>Thao tác</th></tr></thead><tbody>'+ (body || '<tr><td colspan="6">Chưa có tiến trình MPI.</td></tr>')+'</tbody></table>');
}
const actionIcons = {hold:'pause',resume:'play',rerun:'refresh',copy:'copy',swap:'swap',up:'up',down:'down',cancel:'trash','clear-process':'trash'};
function jobButton(host, job, action, label) {
  const station = state[host.id], disabled = !station.ok || operating || (station.detail?.queue_error && action!=='clear-process');
  const moveLabel = action === 'up' ? 'Di chuyển lên' : action === 'down' ? 'Di chuyển xuống' : '';
  const name = moveLabel ? ` aria-label="${moveLabel} tác vụ #${esc(job.id)}" title="${moveLabel}"` : '';
  const glyph = action === 'cancel' && job.state === 'running' ? 'stop' : actionIcons[action];
  return `<button type="button"${name} data-action="${action}" data-host="${esc(host.id)}" data-id="${esc(job.id)}" ${job.history_key?`data-history-key="${esc(job.history_key)}"`:''} ${disabled ? 'disabled' : ''}>${icon(glyph)}<span>${label}</span></button>`;
}
const jobActions = {
  running:[['cancel','Dừng']], queued:[['hold','Tạm giữ'],['up','Lên'],['down','Xuống'],['swap','Hoán đổi'],['cancel','Xóa']],
  held:[['resume','Tiếp tục'],['cancel','Xóa']], finished:[['rerun','Chạy lại'],['cancel','Xóa']], hold_review:[['cancel','Xóa bản ghi']]
};
function sourceName(host) {
  return workHost ? '' : `<span class="source-name">${icon('server')}${esc(host.name)}</span>`;
}
const jobLabels = {running:'Đang chạy',queued:'Đang chờ',held:'Tạm giữ',hold_review:'Cần kiểm tra',finished:'Kết thúc'};
function renderJobs() {
  if (!['tasks','queue','history'].includes(tab)) return;
  updateWorkBar();
  const filter = $('jobfilter').value, query = $('search').value.trim().toLowerCase();
  const chosen = visibleHosts();
  const readable = chosen.filter(host=>visibleJobs(host) != null);
  const managed = readable.some(host=>!!state[host.id].detail);
  const jobs = readable.flatMap(host=>visibleJobs(host).map(job=>({host,job}))).filter(({job}) => {
    if (tab === 'history' && job.state !== 'finished') return false;
    if (tab === 'queue' && !['running','held','queued','hold_review'].includes(job.state)) return false;
    if (tab === 'tasks' && filter !== 'all' && job.state !== filter) return false;
    return !query || [job.id,job.command,job.directory].some(value=>String(value ?? '').toLowerCase().includes(query));
  });
  const titles = {tasks:'Danh sách tác vụ',queue:'Đang chạy và hàng đợi',history:'Tác vụ đã kết thúc'};
  setText($('work-title'),titles[tab]+' · '+(readable.length ? jobs.length : '—'));
  if (tab === 'queue') jobs.sort((a,b) => {
    const rank = job => job.state === 'running' ? 0 : ['queued','held'].includes(job.state) ? 1 : 2;
    return rank(a.job)-rank(b.job);
  });
  const body = jobs.map(({host,job}) => {
    const label = job.state === 'finished' && job.code != null
      ? (resultKind(job.code) === 'success' ? 'Hoàn thành' : 'Lỗi '+job.code) : jobLabels[job.state] || job.state;
    const editable = !!state[host.id].detail && job.source!=='process';
    const rebootJob=job.label==='DFT-REBOOT';
    const allowedActions=rebootJob ? (['queued','held','running'].includes(job.state) ? [['cancel','Hủy khởi động lại']] : []) : (jobActions[job.state] || []);
    const actions = editable ? allowedActions.map(([action,text])=>jobButton(host,job,action,text)) : [];
    if (state[host.id].detail && job.source==='process' && job.state==='finished' && job.history_key)
      actions.push(jobButton(host,job,'clear-process','Xóa bản ghi'));
    if (state[host.id].detail && job.directory) actions.push(jobButton(host,job,'copy','Sao chép đường dẫn'));
    const folder = job.directory || (editable ? '' : 'Máy chưa ghi thư mục');
    const id = job.id == null ? '—' : '#'+esc(job.id);
    const source = job.source === 'process' ? '<span class="job-source">Ngoài TSP</span>' : '';
    const controls = managed ? `<td><div class="row-actions">${actions.length ? actions.join('') : 'Chỉ xem'}</div></td>` : '';
    return `<tr><td>${sourceName(host)}${id}${source}</td><td>${esc(job.command)}<div class="path">${esc(folder)}</div></td><td>${statusBadge(job.state === 'finished' ? resultKind(job.code) : job.state,label)}</td><td>${elapsed(job.elapsed)}</td>${controls}</tr>`;
  }).join('');
  let empty = !readable.length ? 'Chưa nhận được danh sách từ máy.' : query || (tab==='tasks' && filter!=='all') ? 'Không có tác vụ phù hợp.' :
    tab==='queue' ? 'Không có tác vụ đang chờ hoặc tạm giữ.' : tab==='history' ? 'Chưa có tác vụ đã kết thúc.' : 'Danh sách tác vụ trống.';
  if (readable.length && readable.length < chosen.length && !body) empty += ' Một số máy chưa có dữ liệu.';
  $('jobtable').classList.toggle('read-only',!managed);
  patchMarkup($('jobtable'),'<table><thead><tr><th>ID</th><th>Tác vụ / thư mục</th><th>Trạng thái</th><th>Thời gian chạy</th>'+(managed?'<th>Thao tác</th>':'')+'</tr></thead><tbody>'+(body || `<tr><td colspan="${managed?5:4}">${empty}</td></tr>`)+'</tbody></table>');
}
async function executeJob(host,action,body) {
  const result = await control(host,action,body);
  const ok = result && !result.error && result.ok !== false && (result.ok === true ||
    (action==='rerun' && result.id != null && String(result.source)===String(body.id)) ||
    (action==='cancel' && ['stop','remove'].includes(result.action)) ||
    (['hold','resume'].includes(action) && result.action===action) ||
    (['reorder','swap'].includes(action) && Array.isArray(result.order)));
  if (!ok) throw Error('Monitor chưa trả kết quả hợp lệ cho lệnh này.');
  return result;
}
async function jobAction(button) {
  const host = hosts.find(h=>h.id === button.dataset.host);
  if (!includesHost(host) || !workViews.includes(tab)) return;
  const station = state[host.id];
  const job = station.detail?.jobs.find(item=>String(item.id) === button.dataset.id &&
    (!button.dataset.historyKey || item.history_key===button.dataset.historyKey));
  if (!job || !station.ok || (station.detail.queue_error && button.dataset.action!=='clear-process') || operating) return;
  let action = button.dataset.action;
  if (action === 'copy') {
    try { await navigator.clipboard.writeText(job.directory); }
    catch { await ui.alert(job.directory); }
    return;
  }
  if (job.source==='process') {
    if (action!=='clear-process' || job.state!=='finished' || !job.history_key) return;
    if (!await ui.ask(`Xóa bản ghi ${job.command} trên ${host.name}? Tệp tính toán vẫn được giữ trên máy.`)) return;
    if (operating || !includesHost(host)) return;
    operating=true;render();
    try {
      const result=await request(host,'/api/central-process-history',{keys:[job.history_key]});
      if (result.action!=='remove' || result.deleted!==1) throw Error('Monitor chưa xác nhận xóa bản ghi.');
    } catch(error) {await ui.alert(error.message);}
    finally {await pendingPolls.get(host.id);await refreshHost(host);operating=false;render();}
    return;
  }
  let body = jobIdentity(job);
  let swapOrder = null;
  if (['up','down','swap'].includes(action)) {
    const expected = station.detail.jobs.filter(item=>item.state === 'queued' || item.hold_key).map(item=>String(item.id));
    const index = expected.indexOf(String(job.id));
    if (index < 0) return;
    if (action === 'swap') {
      const other = await ui.ask('Hoán đổi #'+job.id+' với job nào trên '+host.name+'? Nhập ID rồi bấm Hoán đổi để áp dụng ngay.',
        {input:true,title:'Hoán đổi vị trí #'+job.id,confirmText:'Hoán đổi'});
      if (other === false) return;
      const target = expected.find(id=>id === String(other).replace(/^#\s*/,'').trim());
      if (target === undefined || target === String(job.id)) {
        await ui.alert('ID không hợp lệ. Hãy nhập ID của một job khác đang chờ trên '+host.name+'.');
        return;
      }
      body = {id:String(job.id),other:target,expected};
      swapOrder = expected.slice();
      const targetIndex = swapOrder.indexOf(target);
      [swapOrder[index],swapOrder[targetIndex]] = [swapOrder[targetIndex],swapOrder[index]];
    } else {
      const position = index + 1 + (action === 'up' ? -1 : 1);
      if (position < 1 || position > expected.length) return;
      body = {id:String(job.id),position,expected};
      action = 'reorder';
    }
  }
  const verb = button.title || button.textContent;
  if (action !== 'swap' && !await ui.ask(`${verb} · Tác vụ #${job.id} trên ${host.name}?`)) return;
  if (!includesHost(host) || !workViews.includes(tab) || operating) return;
  operating = true;
  render();
  $('work-result').hidden = true;
  try {
    const result = await executeJob(host,action,body);
    if (swapOrder && (result.order.length !== swapOrder.length ||
        result.order.some((id,index)=>String(id)!==swapOrder[index]))) {
      throw Error('Monitor trả về thứ tự khác yêu cầu. Hãy làm mới hàng đợi.');
    }
    if (includesHost(host) && workViews.includes(tab)) {
      const next = action==='rerun' && result.id!=null ? ' · Tác vụ mới #'+result.id : '';
      const changed = action==='swap'
        ? host.name+' đã hoán đổi #'+job.id+' với #'+body.other+'.'
        : host.name+' đã xác nhận “'+verb.trim()+'” cho tác vụ #'+job.id+next+'.';
      setText($('work-result'),changed);
      $('work-result').hidden=false;
    }
  } catch (error) {
    if (refused(error)) {
      station.detail=null;
      station.nextManagedRead=0;
      await ui.ask(host.name+' chưa chấp nhận quyền điều khiển của phiên này. Vào Cài đặt → Quyền điều khiển để dùng liên kết của chủ máy.',{info:true,host,title:host.name});
    }
    else await ui.alert('Chưa xác nhận thao tác. Hãy kiểm tra trạng thái tác vụ trước khi thử lại. '+error.message);
  } finally {
    await pendingPolls.get(host.id);
    await refreshHost(host);
    operating = false;
    render();
  }
}
function renderNotices() {
  const entries = [];
  const chosen = visibleHosts().filter(host=>globalThis.DFTDeviceNotices?.enabled(host)!==false);
  const sources = chosen.map(host => {
    const station = state[host.id];
    const local = !station.history && !!station.receipts?.history.length;
    const feed = station.history || (local ? station.receipts : null);
    const count = Number(feed?.count) || 0;
    let label = count + ' chưa đọc';
    if (local) label += ' · Trên thiết bị này';
    else if (station.historyError) label = station.noticesInNative ? 'Chưa có quyền đọc' : feed ? 'Lần nhận gần nhất' : 'Chưa nhận được dữ liệu';
    else if (!feed) label = 'Đang lấy tin…';
    const feedState = !local && station.historyError ? (station.noticesInNative ? 'denied' : feed ? 'cached' : 'offline') : !feed ? 'loading' : count ? 'unread' : 'read';
    const action = (key,text,id) => `<button data-host="${esc(host.id)}" data-push="${key}" ${local ? `data-local="true"` : ''} ${id===undefined?'':`data-history="${id}"`} ${(!local && station.historyError)||operating?'disabled':''}>${text}</button>`;
    for (const item of feed?.history || []) {
      const info = DFTNotice.describe(item);
      const stamp = info.ms === null ? 'Máy chưa ghi nhận' :
        `<time datetime="${new Date(info.ms).toISOString()}">${esc(info.time)}</time>`;
      entries.push({time:info.ms ?? -Infinity, markup:
        `<article class="notice-card ${item.read?'':'unread'}"><div class="notice-line"><span class="notice-source">${esc(host.name)}</span>
        <strong>${esc(info.task)}</strong>${statusBadge(resultKind(item.code),info.result)}${statusBadge(item.read?'read':'unread',item.read?'Đã đọc':'Chưa đọc')}</div>
        <dl class="notice-details"><dt>Thư mục</dt><dd dir="auto">${esc(info.folder || 'Máy chưa ghi đường dẫn')}</dd>
        <dt>${info.timeLabel}</dt><dd>${stamp}</dd></dl>
        ${item.command ? `<details><summary>Lệnh chạy</summary><div>${esc(item.command)}</div></details>` : !info.folder && item.body ? `<p>${esc(item.body)}</p>` : ''}
        ${!item.read && Number.isSafeInteger(item.history_id)?action('read','Đánh dấu đã đọc',item.history_id):''}</article>`});
    }
    return `<div class="notice-summary"><strong>${esc(host.name)}</strong>${statusBadge(feedState,label)}<div class="notice-controls">
      ${count?action('read','Đọc tất cả'):''}${feed?.history?.length?action('clear','Xóa tất cả'):''}</div></div>`;
  });
  entries.sort((a,b) => b.time-a.time);
  const empty = !chosen.length ? 'Thông báo từ máy này đang tắt trên thiết bị.' : chosen.every(h=>state[h.id].history && !state[h.id].historyError)
    ? 'Chưa có thông báo.' : 'Thông báo sẽ xuất hiện khi Console nhận được dữ liệu từ máy.';
  patchMarkup($('notices'),sources.join('') + (entries.map(e=>e.markup).join('') || '<p class="notice-state">'+empty+'</p>'));
}
function renderResources() {
  const chosen = visibleHosts(), live = chosen.filter(h=>state[h.id].ok).map(h=>state[h.id].data);
  const sum = fn=>live.length && live.every(d=>n(fn(d))!==null) ? live.reduce((total,d)=>total+fn(d),0) : null;
  const threads = sum(d=>d.threads);
  const weighted = sum(d=>n(d.cpu)!==null && n(d.threads)!==null ? d.cpu*d.threads : null);
  const cpu = threads && weighted!==null ? weighted/threads : null;
  const title = workHost ? 'Tài nguyên '+esc(workHost.name) : 'Tài nguyên hệ thống';
  const cards = chosen.map(host=>{
    const s = state[host.id], d = s.data || {};
    const disk = DFTTelemetry.read(d).disk;
    const fields = [
      ['CPU',fmt(d.cpu,'%')],['RAM',fmt(d.ram?.used)+' / '+fmt(d.ram?.total,' GiB')],
      ['Nhiệt độ',fmt(d.cpu_temperature?.celsius,' °C')],['Dung lượng',disk.used === null ? '—' : fmt(disk.used / 1073741824)+' / '+fmt(disk.total / 1073741824,' GiB')],
      ['MPI ranks',fmt(d.mpi_ranks)],['Phiên bản',d.ui_version || '—']
    ];
    const apiKind = s.detail && s.ok ? 'online' : s.manageInNative ? 'denied' : 'offline';
    const noticeKind = s.history && !s.historyError ? 'online' : s.noticesInNative ? 'denied' : 'offline';
    return `<article class="resource-card" data-resource-host="${esc(host.id)}"><h3>${icon('server')}${esc(host.name)}</h3>
      <dl>${fields.map(([name,value])=>`<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
      <div class="resource-health">${statusBadge('success',fmt(d.counts?.success)+' hoàn thành')}${statusBadge('failed',fmt(d.counts?.failed)+' lỗi')}</div>
      <div class="resource-health">${statusBadge(apiKind,'API · '+(apiKind==='online' ? 'Sẵn sàng' : s.detailError || s.reason || 'Chưa có dữ liệu'))}
        ${statusBadge(noticeKind,'Thông báo · '+(noticeKind==='online' ? 'Sẵn sàng' : s.historyError || 'Chưa có dữ liệu'))}</div></article>`;
  });
  patchMarkup($('resources'),`<h2>${title}</h2><p class="resource-totals">CPU ${fmt(cpu,'%')} · RAM ${fmt(sum(d=>d.ram?.used))} / ${fmt(sum(d=>d.ram?.total),' GiB')}</p><div class="resource-grid">${cards.join('')}</div>`);
}
document.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.installHost) {
    const host = hosts.find(item => item.id === button.dataset.installHost);
    if (host) showInstallHelp(host);
    return;
  }
  if (button.dataset.jobList) {
    workHost = hosts.find(host=>host.id === button.dataset.host);
    if (workHost) {
      select('queue');
      $('work-hosts').querySelector('[aria-selected="true"]').focus();
    }
  }
});
async function updateLocalNotices(button) {
  const host = hosts.find(h=>h.id===button.dataset.host);
  if (!host || !includesHost(host) || tab!=='notifications' || operating) return;
  const station = state[host.id];
  if (station.history || !station.receipts) return;
  const ids = button.dataset.history ? [Number(button.dataset.history)] : station.receipts.history.map(row=>row.history_id);
  if (!button.dataset.history && !await ui.ask(button.textContent+' trên thiết bị này cho '+host.name+'?')) return;
  if (station.history || !includesHost(host) || tab!=='notifications' || operating) return;
  operating=true;
  try {
    station.noticeRevision=(station.noticeRevision || 0)+1;
    station.receipts=await DFTNotice.receipts(host.id,button.dataset.push,ids);
  } catch {await ui.alert('Thiết bị chưa lưu được thay đổi thông báo.');}
  finally {operating=false; render(host);}
}
document.addEventListener('click',async e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.tab)select(b.dataset.tab);if(b.dataset.action)await jobAction(b);if(b.dataset.local){await updateLocalNotices(b);return}if(b.dataset.push){let h=hosts.find(h=>h.id===b.dataset.host),x=h && state[h.id].history;if(tab!=='notifications'||!includesHost(h)||!x||state[h.id].historyError||operating)return;if(!b.dataset.history&&!await ui.ask(b.textContent+' trên '+h.name+'?'))return;if(tab!=='notifications'||!includesHost(h)||operating)return;let through=Math.max(0,...(x.history||[]).map(i=>Number(i.history_id)||0));if(!Number.isInteger(through)){await ui.alert('Không xác định được mốc thông báo. Hãy tải lại dữ liệu trước khi thử lại.');return}operating=true;try{safelyApplyHistory(h,await control(h,'push/'+b.dataset.push,b.dataset.history?{history:true,history_id:Number(b.dataset.history)}:{history:true,through_id:through}))}catch(e){if(refused(e))await ui.alert(h.name+' chưa cấp quyền thay đổi thông báo cho Console.');else await ui.alert(e.message)}finally{await pendingNotices.get(h.id);operating=false;await refreshNotices(h,false)}}});for(let id of ['jobfilter','search'])$(id).addEventListener(id==='search'?'input':'change',renderJobs);
function setArt(off){document.body.classList.toggle('art-off',off);$('art-toggle').textContent=off?'Hiện ảnh máy chủ':'Ẩn ảnh máy chủ';$('art-toggle').setAttribute('aria-label',off?'Hiện ảnh máy chủ':'Ẩn ảnh máy chủ');$('art-toggle').title=off?'Hiện ảnh máy chủ':'Ẩn ảnh máy chủ';$('art-toggle').setAttribute('aria-pressed',String(off));store.set('ui:art-off',off);DFTSync.change('artOff',off)}
setArt(store.get('ui:art-off')??matchMedia('(max-width:1100px)').matches);$('art-toggle').onclick=()=>setArt(!document.body.classList.contains('art-off'));
// The header slogan animates in CSS and remains mounted during data updates.
const shellHeader = document.querySelector('header');
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--header-edge',shellHeader.getBoundingClientRect().height+'px');
}).observe(shellHeader);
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
setRail(store.get('ui:rail-collapsed') ?? true);

globalThis.DFTCanReload = () => tab !== 'view' && !DFTBrowser.preparing() && !operating && !(tab==='settings' && !$('settings-permissions').hidden && ($('access-input').value || $('access-url').value)) && !$('action-dialog').open && ![...document.querySelectorAll('input,textarea')].some(el=>el.value && document.activeElement === el);
function startPreferences(){if(hosts.length)DFTSync.start({store,request,status:(text,kind)=>patchMarkup($('sync-status'),statusBadge(kind,text)),host:hosts.find(h=>h.id==='pc')||hosts[0],apply:p=>{
  if(typeof p.artOff==='boolean' && p.artOff!==document.body.classList.contains('art-off'))setArt(p.artOff);
  if(typeof p.railCollapsed==='boolean' && p.railCollapsed!==document.body.classList.contains('rail-collapsed'))setRail(p.railCollapsed);
  globalThis.DFTDeviceNotices?.applyShared(p);
}});}
addEventListener('online',resumeUpdates);addEventListener('offline',resumeUpdates);document.addEventListener('visibilitychange',resumeUpdates);
function restoreView() {
  const params = new URL(location.href).searchParams;
  const saved = history.state?.dftView;
  const host = machineFromLink();
  if (host) {
    location.replace(host.url + '/');
    return false;
  }
  workHost = hosts.find(h=>h.id === params.get('host')) || null;
  select(params.get('muc') || saved?.tab || 'overview');
  return true;
}
addEventListener('popstate',restoreView);
addEventListener('pageshow',event=>{if(event.persisted)resumeUpdates(event)});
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
if (!initialMachine && restoreView()) {void DFTBrowser.start();startPreferences();resumeUpdates();}
