const assert = require('node:assert/strict');
require('../telemetry.js');

const GiB = 1024 ** 3;
const measured = DFTTelemetry.read({disk:{total_bytes:100*GiB,available_bytes:38*GiB,
  free_bytes:40*GiB,used_bytes:60*GiB},cpu_temperature:{celsius:93}});
assert.equal(measured.disk.percent,60);
assert.equal(measured.disk.used,60*GiB);
assert.equal(DFTTelemetry.read({disk:{total_bytes:100,free_bytes:40}}).disk.percent,60);
assert.equal(DFTTelemetry.read({disk:{total_bytes:100,available_bytes:38}}).disk.percent,62);
const markup=DFTTelemetry.render({disk:{total_bytes:100*GiB,used_bytes:60*GiB},cpu_temperature:{celsius:93}});
assert.match(markup,/Dung lượng/);
assert.doesNotMatch(markup,/60 GiB \/ 100 GiB/);
assert.match(markup,/data-metric="disk"[\s\S]*?metric-reading">60<small>%<\/small>/);
assert.match(markup,/0–100 °C/);
assert.match(markup,/data-metric="temperature"[\s\S]*?<text[^>]*>100<\/text>/);
console.log('Telemetry uses measured disk space and a 100 °C scale.');
