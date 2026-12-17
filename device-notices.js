/* One opt-in at the Console. Each monitor signs deliveries with its existing key. */
globalThis.DFTDeviceNotices = (() => {
  const enabledKey = 'ui:device-notices';
  const status = new Map();
  const button = document.getElementById('enable-notices');
  const hint = document.getElementById('device-notice-status');
  const switches = document.createElement('div');
  switches.className = 'notice-host-switches';
  switches.setAttribute('aria-label','Thông báo từ từng máy');
  document.querySelector('.device-notice-head').after(switches);
  const hostEnabled = host => host.consoleAllowed!==false && store.get('ui:notice-host:'+host.id) !== false;
  const privateRoute = '/api/central-push', publicRoute = '/api/central-overview-push';
  const supported = 'Notification' in window && 'serviceWorker' in navigator &&
    ('PushManager' in window || 'pushManager' in (globalThis.ServiceWorkerRegistration?.prototype || {}));
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const needsInstall = apple && !installed;
  let optedIn = store.get(enabledKey) === true, asking = false, permissionHint = '';
  const active = () => supported && Notification.permission === 'granted' && optedIn;
  for (const host of hosts) status.set(host.id,{busy:false,registered:false,retry:0});
  function render() {
    const records = hosts.filter(hostEnabled).map(host=>status.get(host.id));
    const allowed = supported && Notification.permission === 'granted';
    const denied = supported && Notification.permission === 'denied';
    let markup;
    button.hidden = needsInstall || !supported || denied || (active() && records.every(r=>r.registered));
    button.disabled = asking || (active() && !records.some(r=>!r.registered && !r.busy));
    button.textContent = active() ? 'Thử lại đăng ký' : 'Bật thông báo trên thiết bị';
    if (needsInstall) markup = statusBadge('info','Trong Safari, chọn Chia sẻ → Thêm vào Màn hình chính. Mở biểu tượng DFT Console, vào Thông báo rồi chạm Bật.');
    else if (!supported) markup = statusBadge('info',apple ? 'Thông báo nền cần iOS hoặc iPadOS 16.4 trở lên và ứng dụng trên Màn hình chính.' : 'Trình duyệt này chỉ hỗ trợ xem hộp thư trong Console.');
    else if (denied) markup = statusBadge('denied',apple ? 'Trên thiết bị, mở Cài đặt → Thông báo → DFT Console và bật Cho phép thông báo.' : 'Hãy cho phép thông báo cho DFT Console trong cài đặt trình duyệt.');
    else {
      const permission = allowed ? (optedIn ? 'Thiết bị đã cho phép thông báo' : 'Thiết bị đã cho phép. Chạm Bật để nhận tin từ các máy.')
        : permissionHint || 'Chạm Bật, sau đó chọn Cho phép khi thiết bị hỏi.';
      markup = statusBadge(allowed ? 'success' : 'info',permission);
      if (optedIn || records.some(r=>r.problem)) markup += visibleHosts().filter(hostEnabled).map(host=>{
        const r=status.get(host.id);
        return statusBadge(r.kind || 'loading',host.name+' · '+(r.label || 'Đang chuẩn bị'));
      }).join(' ');
    }
    patchMarkup(hint,markup);
    switches.innerHTML = hosts.filter(host=>host.consoleAllowed!==false).map(host => {
      const enabled = hostEnabled(host);
      const r = status.get(host.id);
      return '<button type="button" class="notice-host-switch" data-notice-host="' + esc(host.id) +
        '" aria-pressed="' + enabled + '" ' + (r.busy ? 'disabled' : '') + '><span>' +
        '<span class="notice-glyph">' + icon('bell') + '</span>' + esc(host.name) + '</span><strong>' +
        (enabled ? 'Bật' : 'Tắt') + '</strong></button>';
    }).join('');
    for (const control of document.querySelectorAll('[data-overview-notice]')) {
      const host = hosts.find(item=>item.id===control.dataset.overviewNotice);
      if (!host) continue;
      const enabled = hostEnabled(host);
      control.setAttribute('aria-pressed',String(enabled));
      control.disabled = status.get(host.id).busy;
      control.setAttribute('aria-label',(enabled ? 'Tắt' : 'Bật')+' thông báo từ '+host.name);
      control.title = control.getAttribute('aria-label');
    }
  }
  async function setHost(host, enabled, broadcast) {
    const r = status.get(host.id);
    if (r.busy) return;
    store.set('ui:notice-host:'+host.id,enabled);
    if (broadcast) DFTSync.change('notice:'+host.id,enabled);
    r.retry = 0;
    render();
    globalThis.DFTConsoleRender?.();
    if (enabled) {
      if (!supported || needsInstall) {
        if (broadcast) {
          store.set('ui:notice-host:'+host.id,false);
          DFTSync.change('notice:'+host.id,false);
          render();
        }
        return;
      }
      if (broadcast && Notification.permission !== 'granted') {
        try { await Notification.requestPermission(); }
        catch { /* Browser settings may block the prompt. */ }
      }
      if (Notification.permission !== 'granted') {
        if (broadcast) {
          store.set('ui:notice-host:'+host.id,false);
          DFTSync.change('notice:'+host.id,false);
          render();
        }
        return;
      }
      rememberOptIn();
      if (active() && !needsInstall) await run(host,r,async()=>{
        if (!r.manager) await prepare(host,r);
        await enroll(host,r);
      });
      else sync();
      if (r.problem) {
        if (broadcast) {
          store.set('ui:notice-host:'+host.id,false);
          DFTSync.change('notice:'+host.id,false);
          render();
        }
      }
      return;
    }
    await run(host,r,async()=>{
      const registration = await navigator.serviceWorker.getRegistration(
        new URL('./notify/'+host.id+'/',location.href));
      const subscription = await registration?.pushManager?.getSubscription();
      if (subscription && !await subscription.unsubscribe()) throw Error('Chưa tắt được thông báo trên thiết bị');
      r.sub=null;r.manager=null;r.registered=false;r.problem=false;
      r.kind='info';r.label='Đã tắt trên thiết bị này';
    });
    if (r.problem) {
      if (broadcast) {
        store.set('ui:notice-host:'+host.id,true);
        DFTSync.change('notice:'+host.id,true);
        render();
      }
    }
  }
  function toggle(host) { return setHost(host,!hostEnabled(host),true); }
  function applyShared(preferences) {
    for (const host of hosts) {
      const enabled = preferences['notice:'+host.id];
      if (typeof enabled === 'boolean' && enabled !== hostEnabled(host)) {
        void setHost(host,enabled,false);
      }
    }
  }
  switches.addEventListener('click', event => {
    const control = event.target.closest('[data-notice-host]');
    const host = hosts.find(item => item.id === control?.dataset.noticeHost);
    if (host) void toggle(host);
  });
  document.addEventListener('click', event => {
    const control = event.target.closest('[data-overview-notice]');
    const host = hosts.find(item => item.id === control?.dataset.overviewNotice);
    if (host) void toggle(host);
  });
  function waitActive(registration) {
    if (registration.active?.state==='activated') return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const worker=registration.installing || registration.waiting || registration.active;
      if (!worker) {reject(Error('Ứng dụng chưa sẵn sàng nhận thông báo'));return;}
      const timer=setTimeout(()=>finish(Error('Ứng dụng chưa khởi động xong dịch vụ thông báo')),12000);
      function finish(error) {
        clearTimeout(timer);
        worker.removeEventListener('statechange',check);
        if (error) reject(error); else resolve();
      }
      function check() {
        if (worker.state==='activated') finish();
        if (worker.state==='redundant') finish(Error('Dịch vụ thông báo chưa khởi động được'));
      }
      worker.addEventListener('statechange',check);
      check();
    });
  }
  function overviewPush(host,body) {return fetchHost(host,host.url,publicRoute,body);}
  async function prepare(host,r) {
    let info;
    r.rotate=false;
    r.route=privateRoute;
    try { info=await request(host,privateRoute); }
    catch (error) {
      if (!refused(error)) throw error;
      r.route=publicRoute;
      try {info=await overviewPush(host);}
      catch (publicError) {
        if ([401,403,404].includes(publicError.status) || publicError.name==='TypeError') {
          throw Error('Máy chưa cung cấp đăng ký thông báo Tổng quan. Kiểm tra bản monitor.');
        }
        throw publicError;
      }
    }
    if (typeof info?.publicKey!=='string') throw Error('Monitor chưa có khóa Web Push');
    const key=Uint8Array.from(atob(info.publicKey.replace(/-/g,'+').replace(/_/g,'/')),ch=>ch.charCodeAt(0));
    if (key.length!==65 || key[0]!==4) throw Error('Khóa Web Push của máy không hợp lệ');
    const script=new URL('./notify-worker.js',location.href);
    script.searchParams.set('host',host.id);
    script.searchParams.set('name',host.name);
    const reg=await navigator.serviceWorker.register(script,{scope:'./notify/'+host.id+'/',updateViaCache:'none'});
    await waitActive(reg);
    const manager=reg.pushManager;
    if (!manager) throw Error('Thiết bị chưa hỗ trợ nhận thông báo nền');
    let sub=await manager.getSubscription();
    if (sub?.options?.applicationServerKey) {
      const previous=new Uint8Array(sub.options.applicationServerKey);
      if (previous.length!==key.length || !previous.every((v,i)=>v===key[i])) {
        if (active()) {await sub.unsubscribe();sub=null;}
        else {r.rotate=true;}
      }
    }
    r.manager=manager;r.key=key;r.sub=sub;
    if (sub && !r.rotate && Notification.permission==='granted') rememberOptIn();
  }
  function rememberOptIn() { optedIn=true;store.set(enabledKey,true);permissionHint=''; }
  async function enroll(host,r) {
    if (!hostEnabled(host)) return;
    if (r.rotate) {
      await r.sub.unsubscribe();
      r.rotate=false;r.sub=null;
      // Safari can require a fresh tap after changing a server key.
    }
    if (!r.sub) r.sub=await r.manager.subscribe({userVisibleOnly:true,applicationServerKey:r.key});
    rememberOptIn();
    const body={subscription:r.sub.toJSON()};
    const result=r.route===publicRoute ? await overviewPush(host,body) : await request(host,privateRoute,body);
    if (result?.registered!==true) throw Error('Monitor chưa xác nhận đăng ký');
    r.registered=true;r.problem=false;r.gesture=false;
    r.kind='success';r.label=r.route===publicRoute ? 'Đã bật gửi nền · Tổng quan' : 'Đã bật gửi nền';
    r.retry=Date.now()+6*3600000;
  }
  function failure(r,error) {
    r.problem=true;r.registered=false;r.kind='hold_review';r.retry=Date.now()+60000;
    if (refused(error) || error.name==='InvalidStateError') r.manager=null;
    if (error.name==='NotAllowedError') {
      r.gesture=true;r.label='Chạm nút để hoàn tất cấp quyền trên thiết bị';
    } else if (refused(error)) r.label='Monitor chưa cho phép đăng ký';
    else if (error.status===409) r.label='Đăng ký thông báo đã tồn tại với khóa khác. Hãy tắt rồi bật lại chuông trên thiết bị.';
    else if (error.status===503) r.label='Web Push chưa sẵn sàng trên máy';
    else if (error.name==='AbortError' || error.name==='TypeError') r.label='Chưa liên lạc được với máy';
    else r.label=error.message || 'Chưa xác nhận đăng ký';
  }
  function run(host,r,work) {
    r.busy=true;r.problem=false;
    // Run immediately. A prepared subscribe() must start in the tap handler on iOS.
    return work().catch(error=>failure(r,error)).finally(()=>{r.busy=false;render();});
  }
  function sync() {
    if (!supported || needsInstall || document.hidden || !navigator.onLine || Notification.permission==='denied') return;
    if (!optedIn && tab!=='notifications') return;
    for (const host of hosts) {
      if (!hostEnabled(host)) continue;
      const r=status.get(host.id);
      if (r.busy || r.gesture || Date.now()<r.retry || (r.manager && !active())) continue;
      if (r.registered) {r.manager=null;r.sub=null;r.registered=false;}
      void run(host,r,async()=>{
        if (!r.manager) await prepare(host,r);
        if (active()) await enroll(host,r);
        else {r.kind='info';r.label='Sẵn sàng nhận thông báo';}
      });
    }
  }
  button.onclick=async()=>{
    if (asking || !supported) return;
    asking=true;render();
    const ready=hosts.filter(h=>{const r=status.get(h.id);return hostEnabled(h) && r.manager && !r.busy && !r.registered;});
    try {
      if (ready.length) {
        // Let the first ready host present the system prompt once. Others follow after permission is granted.
        const targets=Notification.permission==='granted' ? ready : ready.slice(0,1);
        await Promise.all(targets.map(h=>{const r=status.get(h.id);r.gesture=false;return run(h,r,()=>enroll(h,r));}));
      } else if (Notification.permission!=='granted') {
        await Notification.requestPermission();
      }
      if (Notification.permission==='granted') rememberOptIn();
      else permissionHint='Thông báo chưa được cho phép. Chạm Bật để thử lại.';
      for (const h of hosts) if (hostEnabled(h) && !ready.includes(h) && !status.get(h.id).registered) status.get(h.id).retry=0;
    } catch {permissionHint='Thiết bị chưa hoàn tất cấp quyền. Chạm Bật để thử lại.';}
    finally {asking=false;sync();render();}
  };
  function resume() {
    if (document.hidden) return;
    for (const r of status.values()) if (!r.registered) r.retry=0;
    sync();render();
  }
  addEventListener('online',resume);
  addEventListener('pageshow',resume);
  document.addEventListener('visibilitychange',resume);
  // A monitor awaiting its push upgrade can still notify on new, readable history
  // while the Console is active. Do not replay the initial history.
  async function received(host, history) {
    if (!active() || !hostEnabled(host) || document.hidden) return;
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
        for (const item of fresh) {
          const info=DFTNotice.describe(item);
          await registration.showNotification(host.name+' · '+info.title,{
          body: info.body,lang:'vi',icon:'./icon-192.png?v=26.40',
          data:{host:host.id},tag:'dft-'+host.id+'-'+item.history_id
          });
        }
      }
      if (last !== newest) store.set(key,newest);
    };
    try {if (navigator.locks) await navigator.locks.request('dft-'+key,work); else await work();} catch {}
  }
  navigator.serviceWorker?.addEventListener('message',event=>{
    if (!event.source?.scriptURL || new URL(event.source.scriptURL).origin !== location.origin) return;
    if (event.data?.type==='dft-inbox') {workHost=hosts.find(h=>h.id===event.data.host) || null;select('notifications');refresh();}
    if (event.data?.type==='dft-overview') {select('overview');refresh();}
    if (event.data?.type==='dft-notice') {
      const host=hosts.find(h=>h.id===event.data.host);
      if(host) {void loadReceipts(host); refreshNotices(host,false);}
    }
  });
  render();
  return {sync,received,render,applyShared,enabled:hostEnabled};
})();
DFTDeviceNotices.sync();
