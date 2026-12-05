/* Values come from the monitor API. Missing or invalid sensors stay unknown. */
globalThis.DFTTelemetry = (() => {
  const number = value => typeof value === 'number' && Number.isFinite(value) ? value : null;
  const bounded = (value, min, max) => number(value) !== null && value >= min && value <= max ? value : null;
  const percent = value => bounded(value, 0, 100);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const format = value => number(value) === null ? '—' : new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 1}).format(value);
  function bytes(value) {
    if (number(value) === null || value < 0) return '—';
    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
    const index = value === 0 ? 0 : Math.min(5, Math.floor(Math.log(value) / Math.log(1024)));
    return `${format(value / 1024 ** index)} ${units[index]}`;
  }
  function read(data = {}) {
    const ram = data.ram || {}, disk = data.disk || {}, sensor = data.cpu_temperature || {};
    const ramTotal = bounded(ram.total, 0.001, Number.MAX_VALUE);
    const ramUsed = ramTotal === null ? null : bounded(ram.used, 0, ramTotal);
    const total = bounded(disk.total_bytes, 1, Number.MAX_SAFE_INTEGER);
    const available = total === null ? null : bounded(disk.available_bytes, 0, total);
    const free = total === null ? null : bounded(disk.free_bytes, 0, total);
    const explicitUsed = total === null ? null : bounded(disk.used_bytes, 0, total);
    const used = explicitUsed ?? (free === null ? null : total - free);
    const occupied = used ?? (available === null ? null : total - available);
    const temperature = bounded(sensor.celsius, -50, 200);
    const critical = bounded(sensor.critical ?? sensor.critical_celsius, 1, 200);
    return {
      cpu: percent(data.cpu), threads: bounded(data.threads, 1, 1000000),
      cores: bounded(data.physical_cores, 1, 1000000),
      ram: {percent: percent(ram.percent) ?? (ramUsed === null ? null : ramUsed / ramTotal * 100), used: ramUsed, total: ramTotal},
      disk: {percent: occupied === null ? null : occupied / total * 100, total, available, availablePercent: available === null ? null : available / total * 100, used, reservedIncluded: used === null, path: typeof (disk.mountpoint ?? disk.path) === 'string' ? disk.mountpoint ?? disk.path : ''},
      temperature: {value: temperature, critical, limit: critical ?? 100, source: typeof sensor.source === 'string' ? sensor.source : 'Cảm biến CPU'}
    };
  }
  const icons = {
    cpu: 'M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3 M9 9h6v6H9z',
    ram: 'M2 6h20v11H2z M5 17v3m4-3v3m4-3v3m4-3v3m4-3v3 M6 9v5m4-5v5m4-5v5m4-5v5',
    temperature: 'M9 14.5V5a3 3 0 0 1 6 0v9.5a5 5 0 1 1-6 0z M12 7v10m6-11h3m-3 4h2 M12 16a2 2 0 1 0 .01 0',
    disk: 'M3 15l2.2-9A2 2 0 0 1 7.1 4.5h9.8A2 2 0 0 1 18.8 6L21 15 M5 14h14a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2z M15.5 17h2'
  };
  // The reference dial sweeps clockwise from 7 o'clock to 5 o'clock.
  function point(fraction, radius) {
    const angle = (150 + 240 * fraction) * Math.PI / 180;
    return [(64 + radius * Math.cos(angle)).toFixed(2), (60 + radius * Math.sin(angle)).toFixed(2)];
  }
  function scale(maximum) {
    const ticks = [], labels = [];
    for (let step = 0; step <= 20; step++) {
      const major = step % 5 === 0;
      const fraction = step / 20;
      ticks.push('M'+point(fraction,49).join(' ')+'L'+point(fraction,major ? 43 : 46).join(' '));
      if (major) {
        const [x,y] = point(fraction,34);
        labels.push(`<text x="${x}" y="${y}" dy=".34em">${maximum*fraction}</text>`);
      }
    }
    return `<path class="scale-ticks" d="${ticks.join(' ')}"/><g class="scale-labels">${labels.join('')}</g>`;
  }
  const scales = {100:scale(100),120:scale(120)};
  const arc = 'M'+point(0,55).join(' ')+' A55 55 0 1 1 '+point(1,55).join(' ');
  function dial(key, label, value, color, detail, unit = '%', maximum = 100) {
    const known = value !== null;
    const fraction = known ? Math.max(0,Math.min(1,value/maximum)) : 0;
    const [x,y] = point(fraction,32);
    const precise = known ? format(value) + unit : 'Chưa có số liệu';
    const info = precise + ' · ' + detail;
    return `<button type="button" class="metric-dial${known ? '' : ' unknown'}" data-metric="${key}" data-description="${escape(info)}" style="--accent:${color}"
        aria-label="${label}, ${escape(precise)}. Xem thông số chi tiết" title="${escape(info)}">
      <span class="metric-head"><span class="metric-label"><svg class="metric-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[key]}"/></svg>${label}</span>
      <span class="metric-reading">${known ? Math.round(value) : '—'}${known ? `<small>${unit}</small>` : ''}</span></span>
      <svg class="gauge-face" aria-hidden="true" viewBox="0 0 128 93">
        <path class="meter-track" d="${arc}"/>
        ${fraction > 0 ? `<path class="meter-fill" d="${arc}" pathLength="100" stroke-dasharray="${fraction*100} 101"/>` : ''}
        ${scales[maximum]}
        ${known ? `<line class="gauge-needle" x1="64" y1="60" x2="${x}" y2="${y}"/><circle class="gauge-hub" cx="64" cy="60" r="4.3"/>` : ''}
      </svg></button>`;
  }
  function render(data, stale = false) {
    const {cpu, threads, ram, disk, temperature} = read(data);
    const memory = ram.total === null ? '—' : `${format(ram.used)} / ${format(ram.total)} GiB`;
    const storage = disk.total === null ? '—' : `${bytes(disk.available)} / ${bytes(disk.total)}`;
    const sensor = temperature.value === null ? 'Máy chưa cung cấp nhiệt độ' : temperature.source;
    const limit = temperature.critical === null ? '' : ` · Ngưỡng cảm biến ${format(temperature.critical)} °C`;
    return `<div class="instruments${stale ? ' is-stale' : ''}"><div class="instrument-grid">
      ${dial('cpu','CPU',cpu,'#197eae',threads === null ? 'Tải CPU' : format(threads)+' luồng xử lý')}
      ${dial('ram','RAM',ram.percent,'#218944','Đã dùng / tổng bộ nhớ: '+memory)}
      ${dial('temperature','Nhiệt CPU',temperature.value,'#ed394b',sensor+limit+' · Thang 0–120 °C','°C',120)}
      ${dial('disk','Ổ trống',disk.availablePercent,'#078c83','Khả dụng / tổng dung lượng: '+storage)}
      </div>${ram.total !== null || disk.total !== null ? `<div class="capacity-strip"><span><b>RAM</b> ${escape(memory)}</span><span><b>Ổ trống</b> ${escape(storage)}</span></div>` : ''}</div>`;
  }
  return {read, render, bytes};
})();
