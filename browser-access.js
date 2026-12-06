/* Grant keys use the monitor origin, independent of shell releases. */
globalThis.DFTBrowser = (() => {
  const sessionKey = host=>'browser-session:'+host.url;
  const pendingKey = host=>'browser-link:'+host.url;
  const active = new Set();
  const nextTry = new Map();
  let timer, invitation, preparing = false, openedInvite = false;
  function capture() {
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
  function report(text) {
    if (!openedInvite || navigator.standalone || matchMedia('(display-mode: standalone)').matches) return;
    const status = document.getElementById('link-status');
    status.textContent = text;
    status.hidden = !text;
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
  async function stage(host,ticket) {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ticket)));
    const linkId = Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    if (store.get(sessionKey(host))?.linkId === linkId) return;
    const key = pendingKey(host);
    if (store.get(key)?.ticket === ticket) return;
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const encoded = btoa(String.fromCharCode(...secret)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
    save(key,{ticket,linkId,credential:'dftb1.'+encoded,until:Date.now()+600000});
  }
  async function exchange(host,entry,isInvite) {
    const controller = new AbortController(), timeout = setTimeout(()=>controller.abort(),7000);
    try {
      return await fetch(host.url+'/api/central-browser',{
        method:isInvite?'POST':'GET',credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal,
        headers:{Authorization:'Bearer '+entry.credential,...(isInvite?{'Content-Type':'application/json'}:{})},
        body:isInvite ? JSON.stringify({action:'link',ticket:entry.ticket}) : undefined
      }).then(async response=>({status:response.status,approved:response.ok && (await response.json()).approved===true}));
    } finally {clearTimeout(timeout);}
  }
  async function resume(host) {
    const pending = store.get(pendingKey(host)), prior = store.get(sessionKey(host));
    const entry = pending || prior;
    if (!entry || (!pending && entry.approved!==false)) return;
    const key = pending ? pendingKey(host) : sessionKey(host);
    if (pending && pending.until <= Date.now()) {
      forget(key);
      report('Liên kết '+host.name+' đã hết hạn. Hãy mở một liên kết mới từ chủ máy.');
      return;
    }
    try {
      const result = await exchange(host,entry,!!pending);
      if (store.get(key)?.credential !== entry.credential) return;
      if (result.approved) {
        save(sessionKey(host),{credential:entry.credential,approved:true,...(pending ? {linkId:pending.linkId} : {})});
        if (pending) forget(key);
        report('');
        changed(host);
      } else if (pending && [400,401,403,404,409,410].includes(result.status)) {
        forget(key);
        report(result.status===410 ? 'Liên kết '+host.name+' đã hết hạn hoặc đã dùng. Hãy mở liên kết mới.' :
          'Máy '+host.name+' chưa chấp nhận liên kết. Kiểm tra bản cập nhật monitor trên máy.');
      } else if (!pending && result.status===401) {
        // Only discard an old, never-activated request. Approved sessions are server-revocable.
        forget(key);
      }
    } catch {
      if (pending) report('Chưa lưu được kết nối với '+host.name+'. Console sẽ tự thử lại.');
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
  async function applyInvite() {
    if (invitation !== undefined) {
      const match = /^([a-z0-9_-]+)[.]([A-Za-z0-9_-]{43})$/.exec(invitation);
      invitation = undefined;
      const host = match && hosts.find(h=>h.id===match[1]);
      if (!host) report('Liên kết máy không hợp lệ.');
      else {
        preparing = true;
        const prepare = ()=>stage(host,match[2]);
        try {
          if (navigator.locks) await navigator.locks.request('dft-link:'+host.url,prepare);
          else await prepare();
        } catch { report('Trình duyệt chưa cho phép lưu kết nối. Hãy mở lại liên kết trong cửa sổ thường.'); }
        finally { preparing = false; }
      }
    }
    poll();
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
  return {start,credential,preparing:()=>preparing || invitation!==undefined};
})();
