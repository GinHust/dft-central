/* Shared preferences live on the existing PC monitor, scoped to Tailscale user. */
globalThis.DFTSync = (() => {
  const key = 'ui:shared-preferences';
  let config, pending = {}, running = false, applying = false, timer, nextReadAt = 0;
  const allowed = value => Object.fromEntries(Object.entries(value || {}).filter(([k,v]) =>
    (['artOff','railCollapsed'].includes(k) || /^notice:[a-z0-9_-]{1,32}$/.test(k)) && typeof v === 'boolean'));
  function persist() { config.store.set(key, {pending}); }
  async function sync() {
    if (!config || running || !navigator.onLine) return;
    running = true;
    let retryPending = false;
    try {
      const sent = {...pending};
      const result = await config.request(config.host, '/api/central-preferences', Object.keys(sent).length ? {patch: sent} : undefined);
      if (!result || !Number.isInteger(result.revision) || !result.preferences || typeof result.preferences !== 'object') throw Error('API cài đặt chưa được nâng cấp');
      for (const [name,value] of Object.entries(sent)) if (pending[name] === value) delete pending[name];
      for (const host of hosts) {
        const name = 'notice:'+host.id;
        const local = config.store.get('ui:notice-host:'+host.id);
        const migrated = 'ui:notice-migrated:'+host.id;
        if (local === false && config.store.get(migrated) !== true &&
            result.preferences[name] !== false && !Object.hasOwn(pending,name)) {
          pending[name] = false;
        }
        if (Object.hasOwn(result.preferences,name) || Object.hasOwn(pending,name)) config.store.set(migrated,true);
      }
      persist();
      const preferences = {...allowed(result.preferences), ...pending};
      applying = true;
      try {config.apply(preferences)} finally {applying = false}
      nextReadAt = Date.now() + (Object.keys(pending).length ? 0 : 1000);
      retryPending = Object.keys(pending).length > 0;
      config.status(Object.keys(pending).length ? 'Đang đồng bộ thay đổi…' : 'Cài đặt đã đồng bộ',Object.keys(pending).length ? 'loading' : 'success');
    } catch(error) {
      nextReadAt = Date.now() + 30000;
      config.status(Object.keys(pending).length ? 'Cài đặt lưu trên thiết bị. Console sẽ tự đồng bộ khi máy PC sẵn sàng.' : 'Cài đặt hiển thị đang lưu trên thiết bị.','cached');
    } finally {
      running = false;
      if (retryPending && navigator.onLine) {
        clearTimeout(timer);
        timer = setTimeout(sync,300);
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
    addEventListener('offline', () => config.status('Thiết bị mất mạng · Cài đặt thay đổi được giữ lại để tự đồng bộ khi kết nối.','offline'));
    document.addEventListener('visibilitychange', () => {if(!document.hidden) sync()});
  }
  function check() { if (!document.hidden && Date.now() >= nextReadAt) return sync(); }
  return {start, change, sync, check};
})();
