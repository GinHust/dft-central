/* The monitor scopes notification preferences to the admin group or this browser. */
globalThis.DFTSync = (() => {
  const key = 'ui:role-preferences-v2';
  let config, pending = {}, running = false, applying = false, timer, nextReadAt = 0;
  const allowed = value => Object.fromEntries(Object.entries(value || {}).filter(([k,v]) =>
    (['artOff','railCollapsed'].includes(k) || /^notice:[a-z0-9_-]{1,32}$/.test(k)) && typeof v === 'boolean'));
  function persist() { config.store.set(key, {pending}); }
  async function sync() {
    if (!config || running || !navigator.onLine) return;
    running = true;
    let retryPending = false;
    let retryDelay = 300;
    try {
      const targets=hosts.filter(host=>host.consoleAllowed!==false);
      if (!targets.length) throw Error('Chưa có máy được cấp quyền');
      const primary=targets[0];
      const replies=await Promise.allSettled(targets.map(async host=>{
        const sent=Object.fromEntries(Object.entries(pending).filter(([name])=>name==='notice:'+host.id ||
          (host===primary && ['artOff','railCollapsed'].includes(name))));
        const result=await config.request(host,'/api/central-preferences',Object.keys(sent).length?{patch:sent}:undefined);
        if (!result || !Number.isInteger(result.revision) || !result.preferences || typeof result.preferences!=='object')
          throw Error('API cài đặt chưa được nâng cấp');
        return {host,sent,preferences:allowed(result.preferences)};
      }));
      const succeeded=replies.filter(item=>item.status==='fulfilled').map(item=>item.value);
      if (!succeeded.length) throw Error('Chưa đọc được cài đặt');
      if (succeeded.length<targets.length) retryDelay=3000;
      const remote={};
      for (const {host,sent,preferences} of succeeded) {
        for (const [name,value] of Object.entries(sent)) if (pending[name]===value) delete pending[name];
        if (host===primary) for (const key of ['artOff','railCollapsed'])
          if (typeof preferences[key]==='boolean') remote[key]=preferences[key];
        const notice='notice:'+host.id;
        if (typeof preferences[notice]==='boolean') remote[notice]=preferences[notice];
      }
      persist();
      const preferences = {...remote, ...pending};
      applying = true;
      try {config.apply(preferences)} finally {applying = false}
      nextReadAt = Date.now() + (Object.keys(pending).length ? 0 : 1000);
      retryPending = Object.keys(pending).length > 0;
      const waiting=Object.keys(pending).length>0 || succeeded.length<targets.length;
      config.status(waiting ? 'Đang đồng bộ thay đổi…' : 'Cài đặt đã đồng bộ',waiting ? 'loading' : 'success');
    } catch(error) {
      nextReadAt = Date.now() + 3000;
      config.status('Cài đặt lưu trên thiết bị; sẽ đồng bộ khi monitor sẵn sàng.','cached');
    } finally {
      running = false;
      if (retryPending && navigator.onLine) {
        clearTimeout(timer);
        timer = setTimeout(sync,retryDelay);
      }
    }
  }
  function change(name, value) {
    if (!config || applying || !Object.hasOwn(allowed({[name]: value}), name)) return;
    pending[name] = value;
    persist();
    clearTimeout(timer);
    timer = setTimeout(sync,300);
  }
  function start(options) {
    config = options;
    pending = allowed(config.store.get(key)?.pending);
    sync();
    addEventListener('online', sync);
    addEventListener('dft-access-change',sync);
    addEventListener('offline', () => config.status('Thiết bị mất mạng · Cài đặt thay đổi được giữ lại để tự đồng bộ khi kết nối.','offline'));
    document.addEventListener('visibilitychange', () => {if(!document.hidden) sync()});
  }
  function check() { if (!document.hidden && Date.now() >= nextReadAt) return sync(); }
  return {start, change, sync, check};
})();
