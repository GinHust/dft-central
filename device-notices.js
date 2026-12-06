/* One opt-in at the Console. Each monitor signs deliveries with its existing key. */
globalThis.DFTDeviceNotices = (() => {
  const enabledKey = 'ui:device-notices';
  const status = new Map();
  const button = document.getElementById('enable-notices');
  const hint = document.getElementById('device-notice-status');
  let lastError = '';
  const supported = 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const needsInstall = apple && !installed;
  const active = () => supported && Notification.permission === 'granted' && store.get(enabledKey) === true;
  function render() {
    button.hidden = needsInstall || !supported || active() || Notification.permission === 'denied';
    let markup;
    if (needsInstall) markup = statusBadge('info','Để nhận khi đóng ứng dụng, thêm DFT Console vào Màn hình chính rồi mở từ biểu tượng chung.');
    else if (!supported) markup = statusBadge('info','Trình duyệt này chỉ hỗ trợ xem hộp thư trong Console.');
    else if (Notification.permission === 'denied') markup = statusBadge('denied','Thiết bị đang chặn thông báo của DFT Console. Bạn có thể cho phép trong cài đặt thông báo.');
    else if (!active()) markup = statusBadge(lastError ? 'hold_review' : 'info',lastError || 'Bật một lần trên thiết bị này để nhận tin từ các máy.');
    else markup = visibleHosts().map(host=>{
      const record = status.get(host.id);
      return statusBadge(record?.kind || 'loading',host.name+' · '+(record?.label || 'Đang đăng ký'));
    }).join(' ');
    patchMarkup(hint,markup);
  }
  async function register(host, record) {
    try {
      const {publicKey} = await request(host,'/api/central-push');
      if (!publicKey) throw Error();
      const key = Uint8Array.from(atob(publicKey.replace(/-/g,'+').replace(/_/g,'/')), ch => ch.charCodeAt(0));
      if (key.length !== 65 || key[0] !== 4) throw Error();
      const script = new URL('./notify-worker.js', location.href);
      script.searchParams.set('host',host.id);
      script.searchParams.set('name',host.name);
      const registration = await navigator.serviceWorker.register(script, {scope:'./notify/'+host.id+'/',updateViaCache:'none'});
      if (!registration.active) await new Promise((resolve,reject) => {
        const worker = registration.installing || registration.waiting;
        if (!worker) return reject(Error());
        const check = () => {
          if (worker.state === 'activated' || worker.state === 'redundant') {
            worker.removeEventListener('statechange',check);
            if (worker.state === 'activated') resolve(); else reject(Error());
          }
        };
        worker.addEventListener('statechange',check);
        check();
      });
      let sub = await registration.pushManager.getSubscription();
      if (sub && sub.options.applicationServerKey) {
        const old = new Uint8Array(sub.options.applicationServerKey);
        if (old.length !== key.length || !old.every((v,i) => v === key[i])) {
          await sub.unsubscribe();
          sub = null;
        }
      }
      if (!sub) sub = await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
      const result = await request(host,'/api/central-push',{subscription:sub.toJSON()});
      if (result.registered !== true) throw Error();
      record.label = 'Đã bật gửi nền';
      record.kind = 'success';
      record.registered = true;
      record.retry = Date.now() + 6 * 3600000;
    } catch (error) {
      record.label = refused(error) ? 'Chưa có quyền đăng ký' : 'Chưa xác nhận gửi nền';
      record.kind = refused(error) ? 'denied' : 'hold_review';
      record.registered = false;
      record.retry = Date.now() + 60000;
    } finally {record.busy = false;render();}
  }
  function sync() {
    if (!active() || document.hidden || !navigator.onLine) return;
    for (const host of hosts) {
      const record = status.get(host.id) || {};
      if (record.busy || record.retry > Date.now()) continue;
      record.busy = true;
      status.set(host.id,record);
      void register(host,record);
    }
  }
  button.onclick = async () => {
    button.disabled = true;
    try {
      if (await Notification.requestPermission() === 'granted') {store.set(enabledKey,true);sync();}
      else lastError = 'Thiết bị chưa cho phép gửi thông báo.';
    } catch {lastError = 'Thiết bị chưa hoàn tất cấp quyền thông báo.';}
    finally {button.disabled = false;render();}
  };
  // A monitor awaiting its push upgrade can still notify on new, readable history
  // while the Console is active. Do not replay the initial history.
  async function received(host, history) {
    if (!active() || document.hidden) return;
    const key = 'notice-cursor:'+host.id;
    const work = async () => {
      const last = store.get(key);
      const items = history.filter(item => Number.isSafeInteger(item.history_id));
      if (!items.length && last !== null) return;
      const newest = Math.max(0,...items.map(item=>item.history_id));
      if (newest < last) return;
      const fresh = last === null ? [] : items.filter(item=>!item.read && item.history_id > last);
      if (fresh.length && !status.get(host.id)?.registered) {
        const registration = await navigator.serviceWorker.getRegistration(location.href);
        if (!registration?.active) return;
        for (const item of fresh) await registration.showNotification(host.name+' · '+(item.title || 'Tác vụ #'+item.id),{
          body: String(item.body || item.directory || item.command || ''),lang:'vi',icon:'./icon-192.png?v=26.15',
          tag:'dft-'+host.id+'-'+item.history_id
        });
      }
      if (last !== newest) store.set(key,newest);
    };
    try {if (navigator.locks) await navigator.locks.request('dft-'+key,work); else await work();} catch {}
  }
  navigator.serviceWorker?.addEventListener('message',event=>{
    if (!event.source?.scriptURL || new URL(event.source.scriptURL).origin !== location.origin) return;
    if (event.data?.type==='dft-inbox') {workHost=hosts.find(h=>h.id===event.data.host) || null;select('notifications');refresh();}
    if (event.data?.type==='dft-notice') {
      const host=hosts.find(h=>h.id===event.data.host);
      if(host) refreshNotices(host,false);
    }
  });
  render();
  return {sync,received,render};
})();
DFTDeviceNotices.sync();
