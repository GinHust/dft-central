/* Shared preferences live on the existing PC monitor, scoped to Tailscale user. */
globalThis.DFTSync = (() => {
  const key = 'ui:shared-preferences';
  let config, pending = {}, running = false, applying = false, timer;
  const allowed = value => Object.fromEntries(Object.entries(value || {}).filter(([k,v]) =>
    (['artOff','railCollapsed'].includes(k) && typeof v === 'boolean') ||
    (k === 'interval' && [0,5,10,30].includes(v))));
  function persist() { config.store.set(key, {pending}); }
  function status(text) { const node = document.getElementById('sync-status'); if(node) node.textContent = text; }
  async function sync() {
    if (!config || running || !navigator.onLine) return;
    running = true;
    try {
      const sent = {...pending};
      const result = await config.request(config.host, '/api/central-preferences', Object.keys(sent).length ? {patch: sent} : undefined);
      if (!result || !Number.isInteger(result.revision) || !result.preferences || typeof result.preferences !== 'object') throw Error('API cài đặt chưa được nâng cấp');
      for (const [name,value] of Object.entries(sent)) if (pending[name] === value) delete pending[name];
      persist();
      const preferences = {...allowed(result.preferences), ...pending};
      applying = true;
      try {config.apply(preferences)} finally {applying = false}
      status(Object.keys(pending).length ? 'Đang đồng bộ thay đổi…' : 'Cài đặt đã đồng bộ · ' + new Date().toLocaleTimeString('vi-VN'));
    } catch(error) {
      status('Cài đặt đang lưu tại thiết bị · ' + error.message + (Object.keys(pending).length ? ' · Sẽ tự gửi lại khi kết nối.' : ''));
    } finally {running = false}
  }
  function change(name, value) {
    if (!config || applying || !Object.hasOwn(allowed({[name]: value}), name)) return;
    pending[name] = value; persist(); clearTimeout(timer); timer = setTimeout(sync, 300);
  }
  function start(options) {
    config = options;
    pending = allowed(config.store.get(key)?.pending);
    sync(); setInterval(sync, 10000);
    addEventListener('online', sync);
    addEventListener('offline', () => status('Thiết bị mất mạng · Cài đặt thay đổi được giữ lại để tự đồng bộ khi kết nối.'));
    document.addEventListener('visibilitychange', () => {if(!document.hidden) sync()});
  }
  return {start, change, sync};
})();
