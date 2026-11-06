import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const window = {};
new vm.Script(await readFile(new URL('../oceanpark_data.js', import.meta.url), 'utf8')).runInNewContext({ window });
const data = window.OCEANPARK_DATA;

function contains(point, polygon) {
  let inside = false;
  for (let i = 0, previous = polygon.length - 1; i < polygon.length; previous = i++) {
    const [x, y] = polygon[i];
    const [previousX, previousY] = polygon[previous];
    if ((y > point[1]) !== (previousY > point[1]) && point[0] < (previousX - x) * (point[1] - y) / (previousY - y) + x) inside = !inside;
  }
  return inside;
}

test('blue lake patches near Ngoc Trai 18 are not interpreted as shophouse footprints', () => {
  // Water positions checked against the source PDF, in page coordinates.
  for (const point of [[2520.36, 909.77], [2601.59, 934.46], [2428.88, 988.29]]) {
    assert.ok(!data.footprints.some(footprint => contains(point, footprint.points)), 'Water must remain clear at ' + point.join(', '));
  }
});
