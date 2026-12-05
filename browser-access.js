/* A browser credential belongs to one public monitor origin and is activated
   by its owner at the monitor's terminal. It is never part of a link or URL. */
globalThis.DFTBrowser = (() => {
  const dialog = document.getElementById('browser-approval');
  const message = document.getElementById('browser-message');
  const command = document.getElementById('browser-command');
  const code = document.getElementById('browser-code');
  const checks = new Map();
  let selected = null, timer = 0, creating = false;
  const storageKey = host => 'browser-session:'+host.url;
  const record = host => store.get(storageKey(host));
  function credential(host) {
    const entry = host.browserPairing && record(host);
    return entry?.approved === true ? entry.credential : null;
  }
  function display(host,text,value='',shell='') {
    if (selected !== host || !dialog.open) return;
    message.textContent=text;
    code.hidden=!value;
    code.textContent=value;
    command.hidden=!shell;
    command.textContent=shell;
  }
  function describe(host,entry) {
    if (entry.approved) {
      display(host,'HP Z840 đã duyệt trình duyệt này. Lần sau Console tự kết nối qua HTTPS. Để thu hồi trên HP, chạy lệnh dưới đây.','',
        'python3 ~/JobMonitor/central_auto.py revoke '+entry.code);
    } else {
      display(host,'Trên HP Z840, mở Terminal và chạy lệnh dưới đây trong vòng 10 phút. Chỉ xác nhận mã đang hiện trên iPad hoặc thiết bị của bạn.',
        entry.code,'python3 ~/JobMonitor/central_auto.py approve '+entry.code);
    }
  }
  async function exchange(host,entry) {
    const controller = new AbortController();
    const timeout = setTimeout(()=>controller.abort(),7000);
    try {
      const response = await fetch(host.url+'/api/central-browser',{
        method:entry?'GET':'POST',credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal,
        headers:entry?{Authorization:'Bearer '+entry.credential}:{'Content-Type':'application/json'},
        body:entry?undefined:JSON.stringify({action:'pair'})
      });
      if (!response.ok) {
        let text = response.status===404 ? 'Cần cập nhật monitor trên HP Z840 để duyệt thiết bị.' : 'Monitor trả HTTP '+response.status+'.';
        try {text=(await response.json()).error || text;} catch {}
        throw Object.assign(Error(text),{status:response.status});
      }
      return response.json();
    } finally {clearTimeout(timeout);}
  }
  function changed(host) {
    dispatchEvent(new CustomEvent('dft-browser-change',{detail:host.id}));
  }
  async function check(host) {
    const old=record(host);
    if (!old || checks.has(host.id)) return;
    checks.set(host.id,true);
    try {
      const result=await exchange(host,old);
      if (record(host)?.credential!==old.credential) return;
      if (result.approved===true && !old.approved) {
        const approved={...old,approved:true};
        store.set(storageKey(host),approved);
        describe(host,approved);
        changed(host);
      }
    } catch(error) {
      if (error.status===401 && record(host)?.credential===old.credential) {
        store.set(storageKey(host),null);
        display(host,'Mã đã hết hạn hoặc quyền đã được thu hồi. Đóng hộp thoại rồi chọn duyệt lại.');
        changed(host);
      }
    } finally {checks.delete(host.id);}
  }
  async function poll() {
    clearTimeout(timer);
    if (document.hidden || initialMachine || typeof store==='undefined') return;
    const waiting=hosts.filter(host=>host.browserPairing && record(host)?.approved===false);
    await Promise.all(waiting.map(check));
    clearTimeout(timer);
    if (waiting.some(host=>record(host)?.approved===false)) timer=setTimeout(poll,4000);
  }
  async function open(host) {
    if (!host?.browserPairing || creating) return;
    selected=host;
    if (!dialog.open) dialog.showModal();
    const old=record(host);
    if (old) {describe(host,old);if(old.approved) await check(host);else void poll();return;}
    creating=true;
    display(host,'Đang xin mã duyệt từ HP Z840…');
    try {
      const result=await exchange(host);
      if (!/^dftb1\.[A-Za-z0-9_-]{43}$/.test(result.credential) || !/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(result.code)) throw Error('Monitor chưa hỗ trợ duyệt trình duyệt.');
      const existing=record(host);
      if (existing) {describe(host,existing);void poll();return;}
      const entry={credential:result.credential,code:result.code,approved:false};
      store.set(storageKey(host),entry);
      if(record(host)?.credential!==entry.credential) throw Error('Safari chưa cho phép lưu quyền trên thiết bị.');
      describe(host,entry);
      void poll();
    } catch(error) {display(host,error.message);}
    finally {creating=false;}
  }
  document.addEventListener('click',event=>{
    const target=event.target.closest('[data-pair-host]');
    if (target) void open(hosts.find(host=>host.id===target.dataset.pairHost));
  });
  document.getElementById('browser-close').onclick=()=>dialog.close();
  addEventListener('DOMContentLoaded',poll);
  document.addEventListener('visibilitychange',poll);
  addEventListener('storage',event=>{
    const host=hosts.find(h=>h.browserPairing && storageKey(h)===event.key);
    if (host) {
      const entry=record(host);
      if (entry) describe(host,entry);
      changed(host);
      void poll();
    }
  });
  return {credential,check};
})();
