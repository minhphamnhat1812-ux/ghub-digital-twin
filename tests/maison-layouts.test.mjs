import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import definitions from '../maison_layouts.json' with { type: 'json' };
import { data, filterUnits, getUnit, getFloorLayout } from '../src/maison_model.mjs';

function contains([x, y], polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
test('all 65 supported floors resolve every drawn room to the correct physical unit', () => {
  let floors = 0, references = 0;
  for (const tower of ['M', 'P']) for (let floor = 1; floor <= 35; floor++) {
    const layout = getFloorLayout(tower, floor);
    if (!layout) continue;
    floors++;
    for (const region of layout.regions) {
      references++;
      const unit = getUnit(region.unitCode);
      assert.ok(unit && unit.tower === tower && unit.floors.includes(floor));
      assert.ok(contains(region.anchor, region.points), `${layout.key}/${region.slot} anchor leaves its room`);
      assert.equal(layout.regions.filter(other => contains(region.anchor, other.points)).length, 1, 'one room click cannot hit two codes');
      assert.ok(region.points.every(([x, y]) => x >= 0 && x <= layout.width && y >= 0 && y <= layout.height));
    }
  }
  assert.equal(floors, 65);
  assert.equal(references, 498);
  for (const [tower, floor] of [['M', 3], ['P', 2], ['M', 36], ['X', 4]]) assert.equal(getFloorLayout(tower, floor), null);
});
test('cropped plan assets match their recorded calibration and source dimensions', async () => {
  assert.deepEqual([definitions.source.width, definitions.source.height], [8057, 8690]);
  assert.equal(Object.keys(definitions.plans).length, 9);
  for (const plan of Object.values(definitions.plans)) {
    const bytes = await readFile(new URL('../' + plan.image, import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), plan.imageSha256, `${plan.image} replaced without rechecking room coordinates`);
    const [x0, y0, x1, y1] = plan.sourceRect;
    assert.ok(Math.abs(plan.height / plan.width - (y1 - y0) / (x1 - x0)) < .00002);
  }
});
test('duplex upper regions keep the parent code, floor area and single physical inventory entry', () => {
  assert.equal(data.units.length, 490);
  assert.equal(filterUnits({ tower: 'M' }).length, 308);
  assert.equal(filterUnits({ tower: 'P' }).length, 182);
  for (const floor of [22, 24, 26, 28, 30, 32, 34]) {
    const layout = getFloorLayout('P', floor);
    for (const [slot, suffix] of [['DP1', '03'], ['DP2', '04']]) {
      const region = layout.regions.find(r => r.slot === slot);
      const code = `P.${floor - 1}-${suffix}`;
      assert.equal(region.unitCode, code);
      assert.equal(region.part, 'upper');
      assert.equal(region.levelNet, 129.74);
      assert.equal(getUnit(code + '(Upper)'), getUnit(code));
      assert.equal(data.units.filter(u => u.code === code).length, 1);
      assert.ok(filterUnits({ tower: 'P', floor }).includes(getUnit(code)));
    }
    assert.equal(filterUnits({ tower: 'P', floor }).length, 6);
  }
  assert.equal(getUnit('P.35-01').type, 'PH1');
  assert.equal(getUnit('P.35-01').areaNet, 397.79);
  assert.equal(getUnit('P.35-02').type, 'PH2');
  assert.equal(getUnit('P.35-02').areaNet, 317.73);
});
test('a saved CMS override on an old upper-floor alias still reaches its parent unit', async () => {
  const window = { MAISON_DATA: structuredClone(data) };
  vm.runInNewContext(await readFile(new URL('../project_data_adapter.js', import.meta.url), 'utf8'), { window, console });
  window.GHUB_DATA.applyOverrides({ units: { maison: { 'P.21-03(Upper)': { status: 'sold', price_tts: 42000000000 } } } });
  const unit = window.MAISON_DATA.units.find(u => u.code === 'P.21-03');
  assert.equal(unit.status, 'sold');
  assert.equal(unit.priceFullVAT, 42000000000);
});
