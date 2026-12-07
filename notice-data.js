/* Shared by the inbox, foreground notifications and each monitor's push worker. */
globalThis.DFTNotice = (() => {
  const format = new Intl.DateTimeFormat('vi-VN', {
    day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
  });
  function instant(value) {
    if (value == null || value === '') return null;
    const numeric = typeof value === 'number' || /^\d{10,13}$/.test(String(value));
    const ms = numeric ? Number(value) * (Number(value) < 1e12 ? 1000 : 1) : Date.parse(value);
    return Number.isFinite(new Date(ms).getTime()) ? ms : null;
  }
  function describe(item) {
    const job = item.job_id ?? item.id;
    const code = item.code;
    const result = code == null ? 'Kết thúc' : Number(code) === 0 ? 'Hoàn thành' : 'Gặp lỗi (mã ' + code + ')';
    const exact = instant(item.finished_at ?? item.completed_at);
    const ms = exact ?? instant(item.time ?? item.created);
    const timeLabel = 'Thời gian';
    const parts = ms === null ? {} : Object.fromEntries(format.formatToParts(ms).map(part=>[part.type,part.value]));
    const time = ms === null ? '' : parts.hour + ':' + parts.minute + ' · ' + parts.day + '/' + parts.month + '/' + parts.year;
    const folder = String(item.directory || '').trim();
    const task = job == null ? (item.title || 'Tác vụ kết thúc') : 'Tác vụ #' + job;
    const title = job == null ? task : task + ' · ' + result;
    const body = [folder && 'Thư mục: ' + folder, time].filter(Boolean).join('\n') || item.body || '';
    return {task,title,body,result,time,timeLabel,ms,folder};
  }

  // Only store event details actually delivered to this browser by its subscription.
  // The monitor remains authoritative for devices with a management session.
  let connection;
  function database() {
    if (!connection) connection = new Promise((resolve,reject) => {
      const request = indexedDB.open('dft-notice-receipts',1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('notices',{keyPath:['host','history_id']});
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {db.close(); connection = null;};
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => {connection = null; throw error;});
    return connection;
  }
  async function receipts(host, action, item) {
    const db = await database();
    const writing = !!action;
    return new Promise((resolve,reject) => {
      const tx = db.transaction('notices',writing ? 'readwrite' : 'readonly');
      const table = tx.objectStore('notices');
      const range = IDBKeyRange.bound([host,0],[host,Number.MAX_SAFE_INTEGER]);
      const lookup = table.getAll(range);
      let rows;
      lookup.onsuccess = () => {
        rows = lookup.result;
        if (action === 'save' && Number.isSafeInteger(item.history_id) && !rows.some(r=>r.history_id===item.history_id)) {
          const {history_id,job_id,directory,code,finished_at,time,title,body} = item;
          const entry = {host,history_id,job_id,directory,code,finished_at,time,title,body,read:false};
          table.put(entry);
          rows.push(entry);
          rows.sort((a,b)=>a.history_id-b.history_id);
          while (rows.length > 100) table.delete([host,rows.shift().history_id]);
        }
        if (action === 'clear' || action === 'read') {
          // Only touch the records the user saw, even if a push arrived before the click.
          for (const row of rows) if (item.includes(row.history_id)) {
            if (action === 'clear') table.delete([host,row.history_id]);
            else {row.read=true; table.put(row);}
          }
          if (action === 'clear') rows=rows.filter(row=>!item.includes(row.history_id));
        }
      };
      tx.oncomplete = () => resolve({history:rows,count:rows.filter(row=>!row.read).length});
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  }
  return {describe,receipts};
})();
