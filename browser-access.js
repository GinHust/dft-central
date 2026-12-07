/* Grant keys use the monitor origin, independent of shell releases. */
globalThis.DFTBrowser = (() => {
  const sessionKey = host=>'browser-session:'+host.url;
  const pendingKey = host=>'browser-link:'+host.url;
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
    const entry = store.get(sessionKey(host));
    return entry?.approved === true && /^dftb1[.][A-Za-z0-9_-]{43}$/.test(entry.credential) ? entry.credential : null;
  }
  const messages = new Map();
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
  async function stage(host,ticket,name) {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ticket)));
    const linkId = Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    if (store.get(sessionKey(host))?.approved && store.get(sessionKey(host))?.linkId === linkId) return true;
    const key = pendingKey(host);
    if (store.get(key)?.ticket === ticket) return;
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const encoded = btoa(String.fromCharCode(...secret)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
    save(key,{ticket,linkId,name,credential:'dftb1.'+encoded,until:Date.now()+86400000});
  }
  async function exchange(host,entry,isInvite) {
    const controller = new AbortController(), timeout = setTimeout(()=>controller.abort(),7000);
    try {
      return await fetch(host.url+'/api/central-browser',{
        method:isInvite?'POST':'GET',credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal,
        headers:{Authorization:'Bearer '+entry.credential,...(isInvite?{'Content-Type':'application/json'}:{})},
        body:isInvite ? JSON.stringify({action:'link',ticket:entry.ticket,name:entry.name}) : undefined
      }).then(async response=>({status:response.status,approved:response.status===200 && (await response.json()).approved===true}));
    } finally {clearTimeout(timeout);}
  }
  async function resume(host) {
    const pending = store.get(pendingKey(host)), prior = store.get(sessionKey(host));
    const entry = pending || prior;
    if (!entry || (!pending && entry.approved!==false)) return;
    const key = pending ? pendingKey(host) : sessionKey(host);
    if (pending && pending.until <= Date.now()) {
      forget(key);
      report('Liên kết '+host.name+' đã hết hạn. Hãy mở một liên kết mới từ chủ máy.',host);
      return;
    }
    try {
      const result = await exchange(host,entry,!!pending);
      if (store.get(key)?.credential !== entry.credential) return;
      if (result.approved) {
        save(sessionKey(host),{credential:entry.credential,approved:true,...(pending ? {linkId:pending.linkId} : {})});
        if (pending) forget(key);
        report(host.name+' đã cấp quyền điều khiển trên thiết bị này.',host);
        changed(host);
      } else if (pending && result.status===202) {
        report('Thiết bị đang chờ admin duyệt trên '+host.name+'.',host);
      } else if (pending && [400,401,403,404,409,410].includes(result.status)) {
        forget(key);
        report(result.status===410 ? 'Liên kết '+host.name+' đã hết hạn hoặc đã dùng. Hãy mở liên kết mới.' :
          'Máy '+host.name+' chưa chấp nhận liên kết. Kiểm tra bản cập nhật monitor trên máy.',host);
      } else if (!pending && result.status===401) {
        // Only discard an old, never-activated request. Approved sessions are server-revocable.
        forget(key);
      }
    } catch {
      if (pending) report('Chưa lưu được kết nối với '+host.name+'. Console sẽ tự thử lại.',host);
    }
  }
  function poll() {
    clearTimeout(timer);
    if (initialMachine || document.hidden || !navigator.onLine) return;
    let waiting = false;
    for (const host of hosts) {
      if (!store.get(pendingKey(host)) && store.get(sessionKey(host))?.approved!==false) continue;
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
    const seen = new Set();
    return tickets.map(value=>{
      const match = /^([a-z0-9_-]+)[.]([A-Za-z0-9_-]{43})$/.exec(value);
      const host = match && hosts.find(h=>h.id===match[1]);
      if (!host || seen.has(host.id)) throw Error('Liên kết điều khiển không hợp lệ.');
      seen.add(host.id);
      return {host,ticket:match[2]};
    });
  }
  async function accept(fragment,name) {
    const entries = parseTickets(fragment);
    const pending = [], ready = [];
    openedInvite = true;
    preparing = true;
    try {
      for (const {host,ticket} of entries) {
        const prepare = ()=>stage(host,ticket,name);
        const activeHere = navigator.locks ? await navigator.locks.request('dft-link:'+host.url,prepare) : await prepare();
        (activeHere ? ready : pending).push(host.name);
        report(activeHere ? host.name+' đã kích hoạt.' : 'Đang kiểm tra quyền trên '+host.name+'.',host);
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
  return {start,credential,importLink,takeOffer(){const link=offer;offer=undefined;return link;},preparing:()=>preparing || invitation!==undefined};
})();
