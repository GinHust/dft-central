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
  function dial(label, value, color, detail, description, unit = '%', maximum = 100) {
    const known = value !== null;
    const fill = known ? Math.max(0, Math.min(100, 100 * value / maximum)) : 0;
    return `<div class="metric-dial" style="--accent:${color}" title="${escape(description)}">
      <span class="metric-label">${escape(label)}</span>
      <span class="metric-reading">${format(value)}${known ? `<small>${unit}</small>` : ''}</span>
      <svg class="meter" aria-hidden="true" viewBox="0 0 48 42">
        <path class="meter-track" pathLength="100" d="M8 35 A20 20 0 1 1 40 35"/>
        ${fill > 0 ? `<path class="meter-fill" pathLength="100" stroke-dasharray="${fill} 100" d="M8 35 A20 20 0 1 1 40 35"/>` : ''}
      </svg>
      <span class="metric-detail">${escape(detail)}</span>
    </div>`;
  }

  function render(data, stale = false) {
    const {cpu, threads, ram, disk, temperature} = read(data);
    const diskSpace = disk.total === null ? 'Chưa có dung lượng' : `Trống ${bytes(disk.available)} / ${bytes(disk.total)}`;
    const memory = ram.total === null ? 'Chưa có dung lượng' : `Dùng ${format(ram.used)} / ${format(ram.total)} GiB`;
    const sensor = temperature.value === null ? 'Chưa có cảm biến' : temperature.critical === null ? temperature.source : `Giới hạn ${format(temperature.critical)} °C`;
    return `<div class="instrument-grid${stale ? ' is-stale' : ''}">
      ${dial('CPU', cpu, '#097b69', threads === null ? 'Chưa có số luồng' : format(threads) + ' luồng xử lý', 'Mức sử dụng CPU')}
      ${dial('Bộ nhớ RAM', ram.percent, '#3872b2', memory, 'Bộ nhớ đã dùng')}
      ${dial('Ổ đĩa', disk.percent, '#8261a8', diskSpace, disk.reservedIncluded ? 'Phần không khả dụng gồm cả dung lượng dự trữ' : 'Dung lượng đã dùng')}
      ${dial('Nhiệt độ CPU', temperature.value, '#c37229', sensor, 'Nhiệt độ theo cảm biến máy chủ', '°C', temperature.limit)}
    </div>`;
  }
  return {read, render, bytes};
})();
