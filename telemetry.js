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
      disk: {percent: occupied === null ? null : occupied / total * 100, total, available, used, reservedIncluded: used === null, path: typeof (disk.mountpoint ?? disk.path) === 'string' ? disk.mountpoint ?? disk.path : ''},
      temperature: {value: temperature, critical, limit: critical ?? 100, source: typeof sensor.source === 'string' ? sensor.source : 'Cảm biến CPU'}
    };
  }
  function dial({label, value, unit = '%', max = 100, color, detail, note, stale = false}) {
    const known = number(value) !== null;
    const progress = known ? Math.max(0, Math.min(1, value / max)) : 0;
    const angle = -130 + 260 * progress;
    const ticks = Array.from({length: 27}, (_, i) => `<line x1="80" y1="17" x2="80" y2="${i % 5 === 0 ? 23 : 20}" transform="rotate(${-130 + i * 10} 80 80)"/>`).join('');
    return `<div class="metric-dial ${known ? '' : 'metric-unknown'} ${stale ? 'metric-stale' : ''}" style="--dial-color:${color}">
      <div class="metric-label">${escape(label)}</div>
      <svg viewBox="0 0 160 140" role="img" aria-label="${escape(label)}: ${known ? format(value) + unit : 'Chưa có dữ liệu'}${stale ? ', dữ liệu cũ' : ''}">
        <g class="dial-ticks">${ticks}</g>
        <circle class="dial-track" cx="80" cy="80" r="48" pathLength="360" stroke-dasharray="260 100" transform="rotate(140 80 80)"/>
        <circle class="dial-fill" cx="80" cy="80" r="48" pathLength="360" stroke-dasharray="${(progress * 260).toFixed(2)} 360" transform="rotate(140 80 80)"/>
        ${known ? `<g class="dial-needle" transform="rotate(${angle} 80 80)"><path d="M78 43 82 43 81 54 79 54Z"/></g>` : ''}
        <text x="80" y="84" class="dial-number" text-anchor="middle">${known ? format(value) : '—'}</text>
        <text x="80" y="101" class="dial-unit" text-anchor="middle">${known ? escape(unit) : 'Chưa có dữ liệu'}</text>
        <text x="28" y="131" class="dial-scale">0</text><text x="132" y="131" text-anchor="end" class="dial-scale">${format(max)}</text>
      </svg>
      <div class="metric-detail">${escape(detail)}</div><div class="metric-note">${escape(note)}</div>
    </div>`;
  }
  function render(data, stale = false) {
    const m = read(data), disk = m.disk, thermal = m.temperature;
    const usageColor = (value, normal) => value >= 95 ? '#dc655b' : value >= 85 ? '#d79a36' : normal;
    return `<div class="instrument-grid">
      ${dial({label: 'CPU', value: m.cpu, color: usageColor(m.cpu, '#1a9c77'), detail: m.threads === null ? 'Chưa có thông số CPU' : `${format(m.threads)} luồng xử lý`, note: 'Mức sử dụng hiện tại', stale})}
      ${dial({label: 'Bộ nhớ RAM', value: m.ram.percent, color: usageColor(m.ram.percent, '#4d8fca'), detail: `${format(m.ram.used)} / ${format(m.ram.total)} GiB`, note: 'Đã dùng / tổng dung lượng', stale})}
      ${dial({label: 'Ổ lưu trữ', value: disk.percent, color: usageColor(disk.percent, '#8a78c4'), detail: `${bytes(disk.available)} / ${bytes(disk.total)}`, note: disk.percent === null ? 'Chưa có thông số ổ đĩa' : disk.reservedIncluded ? 'Khả dụng / tổng · vòng gồm dự trữ' : 'Khả dụng / tổng · vòng đã dùng', stale})}
      ${dial({label: 'Nhiệt độ CPU', value: thermal.value, unit: '°C', max: thermal.limit, color: thermal.critical !== null && thermal.value >= thermal.critical ? '#dc655b' : '#d99543', detail: thermal.critical === null ? thermal.source : `Ngưỡng cảm biến: ${format(thermal.critical)} °C`, note: thermal.value === null ? 'Máy chưa cung cấp cảm biến' : thermal.critical === null ? 'Thang đo 0–100 °C' : 'Theo giới hạn cảm biến máy', stale})}
    </div>`;
  }
  return {read, render, bytes};
})();
