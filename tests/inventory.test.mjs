import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const adapter = await readFile(new URL('../project_data_adapter.js', import.meta.url), 'utf8');
function runtime(window) { vm.runInNewContext(adapter, { window }); return window.GHUB_DATA; }

test('search reaches the last lot beyond the old 1000-entry limit and accepts unaccented codes', () => {
  const lots = Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [`VK-${i}`, { code: `VK-${i}` }]));
  lots.tail = { code: 'ĐLHV-581', price: 5.62 };
  const data = runtime({ HVB_LOTS_META: lots });
  assert.equal(data.searchInventory('VK-1499', 'hvb')[0].code, 'VK-1499');
  assert.equal(data.searchInventory('dlhv581', 'hvb')[0].code, 'ĐLHV-581');
});
test('search reaches every tower unit and retains live price/status changes', () => {
  const properties = { code: 'M.3109', priceFullVAT: 9000000000 };
  const window = { MAGNOLIA_DATA: { geojsons: { unitsByTower: { M: { features: [{ properties }] } } } } };
  const data = runtime(window);
  assert.equal(data.searchInventory('m3109', 'magnolia')[0].code, 'M.3109');
  properties.priceFullVAT = 10000000000;
  assert.equal(data.searchInventory('m3109', 'magnolia')[0].properties.priceFullVAT, 10000000000);
});
test('exact codes beat partial matches and the current project wins equal codes', () => {
  const data = runtime({ HVB_LOTS_META: { a: { code: 'A-1' }, b: { code: 'A-10' } }, VGP_LOTS_META: { a: { code: 'A-1' } } });
  const results = data.searchInventory('a1', 'vgp');
  assert.equal(results[0].project, 'vgp');
  assert.equal(results[1].code, 'A-1');
  assert.equal(results[2].code, 'A-10');
});

test('King Park, Hai Van Bay and Ha Long keep their real roof colors and elevations in portal and showrooms', async () => {
  for (const project of ['kingpark', 'hvb', 'vhhl']) {
    const window = {};
    vm.runInNewContext(await readFile(new URL(`../${project}_data.js`, import.meta.url), 'utf8'), { window });
    runtime(window);
    const prefix = project.toUpperCase();
    for (const feature of window[prefix + '_LOTS_3D'].features) {
      const properties = feature.properties;
      assert.ok(properties.h > 0, `${project} ${properties.code}: 3D height is missing`);
      assert.match(properties.color, /^#[a-f0-9]{6}$/i, `${project} ${properties.code}: roof color is missing`);
      assert.equal(window[prefix + '_LOTS_META'][properties.code].height, properties.h);
    }
  }
});
