import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

// The original tmb-full.jpg?v=6 masterplan's geographic-to-image calibration.
const calibration = {
  o: [106.94510662593794, 20.959583083976934],
  x: [875.4109960676597, 65.74350598089143, 57.739561622241915],
  y: [67.96912188562428, -1391.1993850113452, 52.88381181874978]
};
const window = {};
vm.runInNewContext(await readFile(new URL('../vhhl_data.js', import.meta.url), 'utf8'), { window });
const ground = await readFile(new URL('../vhhl_ground.jpg', import.meta.url));
function toPlan([lng, lat]) {
  const dx = lng - calibration.o[0], dy = lat - calibration.o[1];
  return [calibration.x[0] * dx + calibration.x[1] * dy + calibration.x[2], calibration.y[0] * dx + calibration.y[1] * dy + calibration.y[2]];
}
test('Ha Long full masterplan corners match its original image calibration, so parcels align with the printed plan', () => {
  assert.equal(window.VHHL_CONFIG.overlay.ground, 'vhhl_ground.jpg');
  assert.equal(createHash('sha256').update(ground).digest('hex'), 'ddf875dad9e07b99ab94cee0118d170588a2842b5f7b9da6a3ee590d898d8635', 'recalibrate the corners if the masterplan image is replaced or cropped');
  const expected = [[0, 0], [100, 0], [100, 100], [0, 100]];
  window.VHHL_CONFIG.overlay.corners.forEach((corner, index) => {
    const projected = toPlan(corner);
    for (let axis = 0; axis < 2; axis++) assert.ok(Math.abs(projected[axis] - expected[index][axis]) < 0.001,
      `corner ${index}, axis ${axis}: image coordinate ${projected[axis].toFixed(3)}%, expected ${expected[index][axis]}%`);
  });
});
