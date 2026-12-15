/* Grant keys use the monitor origin, independent of shell releases. */
globalThis.DFTBrowser = (() => {
  const sessionKey = host=>'browser-session:'+host.url;
  const pendingKey = host=>'browser-link:'+host.url;
  function migrateApprovedSession(host) {
    if (store.get(sessionKey(host))) return;
    for (const oldUrl of host.legacyUrls || []) {
      const prior = store.get('browser-session:'+oldUrl);
      if (prior?.approved !== true || !/^dftb1[.][A-Za-z0-9_-]{43}$/.test(prior.credential)) continue;
      store.set(sessionKey(host),prior);
      break;
    }
  }
  const active = new Set();
  const nextTry = new Map();
  let timer, invitation, offer, preparing = false, openedInvite = false;
  function capture() {
    if (location.hash.startsWith('#manage=')) {
      offer=location.href;
      const url=new URL(location.href);
      url.hash='';url.searchParams.set('muc','settings');
      history.replaceState(history.state,'',url);
      dispatchEvent(new Event('dft-management-offer'));
      return;
    }
    if (!location.hash.startsWith('#connect=')) return;
    openedInvite = true;
    invitation = location.hash.slice(9);
    const url = new URL(location.href);
    url.hash = '';
    history.replaceState(history.state,'',url);
  }
  capture();
  function credential(host) {
    migrateApprovedSession(host);
    const entry = store.get(sessionKey(host));
    return entry?.approved === true && /^dftb1[.][A-Za-z0-9_-]{43}$/.test(entry.credential) ? entry.credential : null;
  }
  const messages = new Map();
  const states = new Map();
  function setState(host,value) { states.set(host.id,value); }
  function report(text,host) {
    if (!openedInvite) return;
    const status = document.getElementById('link-status');
    messages.set(host?.id || '',text);
    status.textContent = [...messages.values()].filter(Boolean).join(' ');
    status.hidden = !status.textContent;
  }
  function changed(host) {
    dispatchEvent(new CustomEvent('dft-browser-change',{detail:host.id}));
  }
  function save(key,value) {
    store.set(key,value);
    if (store.get(key)?.credential !== value.credential) throw Error('Trình duyệt chưa cho phép lưu kết nối.');
  }
  function forget(key) {
    try {localStorage.removeItem(key);} catch {}
  }
  async function stage(host,ticket,name,batch='') {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ticket)));
    const linkId = Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    if (store.get(sessionKey(host))?.approved && store.get(sessionKey(host))?.linkId === linkId) return true;
    const key = pendingKey(host);
    if (store.get(key)?.ticket === ticket) {
      const entry=store.get(key);
      if (entry.name!==name) save(key,{...entry,name,nameConflict:false});
      return;
    }
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const encoded = btoa(String.fromCharCode(...secret)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
    save(key,{ticket,linkId,name,batch,credential:'dftb1.'+encoded,until:Date.now()+(/^[0-9]{6}$/.test(ticket)?120000:86400000)});
  }
  async function exchange(host,entry,isInvite) {
    const controller = new AbortController(), timeout = setTimeout(()=>controller.abort(),7000);
    try {
      return await fetch(host.url+'/api/central-browser',{
        method:isInvite?'POST':'GET',credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal,
        headers:{Authorization:'Bearer '+entry.credential,...(isInvite?{'Content-Type':'application/json'}:{})},
        body:isInvite ? JSON.stringify({action:'link',ticket:entry.ticket,name:entry.name,batch:entry.batch||''}) : undefined
      }).then(async response=>{
        const data=await response.json().catch(()=>({}));
        return {status:response.status,approved:response.status===200 && data.approved===true,admin:data.admin===true,error:data.error};
      });
    } finally {clearTimeout(timeout);}
  }
  async function resume(host) {
    const pending = store.get(pendingKey(host)), prior = store.get(sessionKey(host));
    const entry = pending || prior;
    if (!entry || (!pending && entry.approved!==false)) return;
    const key = pending ? pendingKey(host) : sessionKey(host);
    if (pending && pending.until <= Date.now()) {
      forget(key);
      setState(host,'Liên kết đã hết hạn; cần tạo liên kết mới.');
      report('Liên kết '+host.name+' đã hết hạn. Hãy mở một liên kết mới từ chủ máy.',host);
      return 'invalid';
    }
    try {
      const result = await exchange(host,entry,!!pending);
      if (store.get(key)?.credential !== entry.credential) return;
      if (result.approved) {
        save(sessionKey(host),{credential:entry.credential,approved:true,admin:result.admin,...(pending ? {linkId:pending.linkId} : {})});
        if (pending) forget(key);
        report(host.name+(result.admin?' đã trở thành admin.':' đã được cấp quyền.'),host);
        setState(host,result.admin?'Đã trở thành admin.':'Đã cấp quyền.');
        changed(host);
        return 'approved';
      } else if (pending && result.status===202) {
        if (!entry.claimed) save(key,{...entry,claimed:true,until:Date.now()+86400000});
        setState(host,'Đã gửi yêu cầu; đang chờ admin duyệt.');
        report('Thiết bị đang chờ admin duyệt trên '+host.name+'.',host);
        return 'pending';
      } else if (pending && result.status===409 && /Tên thiết bị/.test(result.error||'')) {
        save(key,{...entry,nameConflict:true});
        setState(host,result.error);
        report(host.name+': '+result.error,host);
        return 'name-conflict';
      } else if (pending && [400,401,403,404,409,410].includes(result.status)) {
        forget(key);
        setState(host,result.status===410?'Liên kết đã hết hạn hoặc đã dùng.':'Monitor từ chối liên kết (HTTP '+result.status+').');
        report(result.status===410 ? 'Liên kết '+host.name+' đã hết hạn hoặc đã dùng. Hãy mở liên kết mới.' :
          'Máy '+host.name+' chưa chấp nhận liên kết. Kiểm tra bản cập nhật monitor trên máy.',host);
        return 'invalid';
      } else if (!pending && result.status===401) {
        // Only discard an old, never-activated request. Approved sessions are server-revocable.
        forget(key);
      }
    } catch {
      setState(host,'Chưa liên lạc được monitor; sẽ thử lại.');
      if (pending) report('Chưa lưu được kết nối với '+host.name+'. Console sẽ tự thử lại.',host);
      return 'retry';
    }
  }
  function poll() {
    clearTimeout(timer);
    if (initialMachine || document.hidden || !navigator.onLine) return;
    let waiting = false;
    for (const host of hosts) {
      if (!store.get(pendingKey(host)) && store.get(sessionKey(host))?.approved!==false) continue;
      if (store.get(pendingKey(host))?.nameConflict) continue;
      waiting = true;
      if (active.has(host.id) || Date.now() < (nextTry.get(host.id)||0)) continue;
      active.add(host.id);
      nextTry.set(host.id,Date.now()+10000);
      const work = ()=>resume(host);
      const attempt = navigator.locks ? navigator.locks.request('dft-link:'+host.url,work) : work();
      void attempt.catch(()=>{}).finally(()=>active.delete(host.id));
    }
    if (waiting) timer=setTimeout(poll,10000);
  }
  function parseTickets(fragment) {
    const tickets = fragment.split('~');
    const matchBatch = /^b[.]([a-f0-9]{32})$/.exec(tickets.at(-1));
    const batch = matchBatch ? matchBatch[1] : '';
    if (matchBatch) tickets.pop();
    const seen = new Set();
    return tickets.map(value=>{
      const match = /^([a-z0-9_-]+)[.]([A-Za-z0-9_-]{43})$/.exec(value);
      const host = match && hosts.find(h=>h.id===match[1]);
      if (!host || seen.has(host.id)) throw Error('Liên kết điều khiển không hợp lệ.');
      seen.add(host.id);
      return {host,ticket:match[2],batch};
    });
  }
  async function accept(fragment,name) {
    const entries = parseTickets(fragment);
    const pending = [], ready = [];
    openedInvite = true;
    preparing = true;
    try {
      for (const {host,ticket,batch} of entries) {
        const prepare = async()=>{const alreadyLinked=await stage(host,ticket,name,batch);return alreadyLinked ? 'approved' : resume(host);};
        const result = navigator.locks ? await navigator.locks.request('dft-link:'+host.url,prepare) : await prepare();
        if (result==='invalid') throw Error('Liên kết '+host.name+' không được chấp nhận. Hãy tạo liên kết mới.');
        if (result==='name-conflict') throw Error('Tên thiết bị đã tồn tại. Hãy đổi tên và thử lại.');
        (result==='approved' ? ready : pending).push(host.name);
        nextTry.delete(host.id);
      }
    } finally {preparing=false;poll();}
    return {ready,pending};
  }
  async function applyInvite() {
    const value=invitation;
    invitation=undefined;
    if (value === undefined) {poll();return;}
    try {await accept(value,store.get('ui:device-name') || 'Thiết bị mới');}
    catch(error) {report(error.message);}
  }
  async function importLink(value,name) {
    let url;
    try {url=new URL(value.trim());} catch {throw Error('Hãy dán toàn bộ liên kết điều khiển của DFT Console.');}
    const home = new URL('./',location.href);
    if (url.origin!==home.origin || (url.pathname!==home.pathname && url.pathname!==home.pathname+'index.html') ||
        url.username || url.password || !/^#(manage|connect)=/.test(url.hash)) throw Error('Liên kết không thuộc DFT Console này.');
    return accept(url.hash.slice(url.hash.indexOf('=')+1),name);
  }
  async function importCode(code,name) {
    if (!/^[0-9]{6}$/.test(code)) throw Error('Nhập mã gồm đúng 6 số.');
    openedInvite=true;
    const results=await Promise.allSettled(hosts.map(async host=>{
      const work=async()=>{await stage(host,code,name);return resume(host);};
      const result=navigator.locks ? await navigator.locks.request('dft-link:'+host.url,work) : await work();
      nextTry.delete(host.id);
      return {host,result};
    }));
    const valid=results.filter(item=>item.status==='fulfilled' && item.value.result!=='invalid');
    if (results.some(item=>item.status==='fulfilled' && item.value.result==='name-conflict'))
      throw Error('Tên thiết bị đã tồn tại. Hãy nhập tên khác rồi dùng lại mã trước khi hết 2 phút.');
    if (!valid.length) throw Error('Mã không hợp lệ hoặc đã hết hạn. Hãy tạo mã mới trên máy admin.');
    poll();
    return {ready:valid.filter(item=>item.value.result==='approved').map(item=>item.value.host.name),
      pending:valid.filter(item=>item.value.result!=='approved').map(item=>item.value.host.name)};
  }
  function start() {
    void applyInvite();
    addEventListener('hashchange',()=>{capture();void applyInvite();});
    addEventListener('online',poll);
    addEventListener('pageshow',poll);
    document.addEventListener('visibilitychange',poll);
    addEventListener('storage',event=>{
      const host=hosts.find(h=>sessionKey(h)===event.key);
      if (host) changed(host);
      if (host || hosts.some(h=>pendingKey(h)===event.key)) poll();
    });
  }
  function status(host) {
    if (store.get(pendingKey(host))) return states.get(host.id) || 'Đang kiểm tra liên kết…';
    if (credential(host)) return store.get(sessionKey(host))?.admin ? 'Đã trở thành admin.' : 'Đã cấp quyền.';
    return states.get(host.id) || 'Chưa có liên kết trên thiết bị này.';
  }
  async function verify(host) {
    const key=credential(host);
    if (!key) return {approved:false,status:401};
    const result=await exchange(host,{credential:key},false);
    if (result.approved && result.admin && store.get(sessionKey(host))?.admin!==true) {
      save(sessionKey(host),{...store.get(sessionKey(host)),admin:true});
    }
    return result;
  }
  return {start,credential,status,verify,pending:host=>!!store.get(pendingKey(host)),importLink,importCode,takeOffer(){const link=offer;offer=undefined;return link;},preparing:()=>preparing || invitation!==undefined};
})();
