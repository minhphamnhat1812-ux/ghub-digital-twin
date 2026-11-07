import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { clipToTile } from '../src/oceanpark_geometry.mjs';
const window = {};
new vm.Script(await readFile(new URL('../oceanpark_data.js', import.meta.url), 'utf8')).runInNewContext({ window });
const data = window.OCEANPARK_DATA;
function area(points) {
  return Math.abs(points.reduce((sum, a, i) => {
    const b = points[(i + 1) % points.length];
    return sum + a[0] * b[1] - b[0] * a[1];
  }, 0) / 2);
}
test('detail tile seams preserve the complete original roof boundaries and areas', () => {
  for (const footprint of data.footprints) {
    let total = 0;
    for (const tile of data.tiles) {
      const clipped = clipToTile(footprint.points, tile);
      for (const [x, y] of clipped) {
        assert.ok(x >= tile.x - 1e-6 && x <= tile.x + tile.width + 1e-6);
        assert.ok(y >= tile.y - 1e-6 && y <= tile.y + tile.height + 1e-6);
      }
      total += area(clipped);
    }
    assert.ok(Math.abs(total - area(footprint.points)) < .01, `Roof ${footprint.id} must have neither gaps nor duplicate areas`);
  }
});
test('a roof spanning four image tiles keeps every corner and intersection', () => {
  const polygon = [[500, 500], [530, 500], [530, 530], [500, 530]];
  const tiles = [0, 512].flatMap(x => [0, 512].map(y => ({ x, y, width: 512, height: 512 })));
  assert.equal(tiles.reduce((sum, tile) => sum + area(clipToTile(polygon, tile)), 0), 900);
});
