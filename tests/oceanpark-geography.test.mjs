import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const calibration = JSON.parse(await readFile(new URL('../src/oceanpark_calibration.json', import.meta.url)));
const window = {};
new vm.Script(await readFile(new URL('../oceanpark_data.js', import.meta.url), 'utf8')).runInNewContext({ window });
const [a, b, c, d, e, f] = calibration.pageToMercator;
function project([x, y]) { return [a * x + b * y + c, d * x + e * y + f]; }
test('the georeference stays within the measured road-junction error budget', () => {
  let sum = 0;
  for (const anchor of calibration.controlPoints) {
    const [lon, lat] = anchor.lngLat;
    const expected = [(lon + 180) / 360, .5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI)];
    const actual = project(anchor.page);
    const meters = Math.hypot(actual[0] - expected[0], actual[1] - expected[1]) * 40075016.68557849 * Math.cos(lat * Math.PI / 180);
    assert.ok(meters < 23, `${anchor.name}: ${meters} m`);
    sum += meters * meters;
  }
  assert.ok(Math.abs(Math.sqrt(sum / calibration.controlPoints.length) - calibration.rmseMeters) < .02);
});
test('all source parcels map to Ocean Park Gia Lam without mirrored orientation', () => {
  assert.ok(a * e - b * d > 0);
  for (const footprint of window.OCEANPARK_DATA.footprints) {
    const [x, y] = project(footprint.center);
    const lon = x * 360 - 180;
    const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI;
    assert.ok(lon > 105.94 && lon < 105.97 && lat > 20.98 && lat < 21.01);
  }
});
