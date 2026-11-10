import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { CmsStore } from '../_worker.js';
import { inventoryFromCSV } from '../inventory.mjs';

const header = 'Mã căn,Giá gồm VAT và KPBT,Loại hình,DTĐ,DTXD,Hướng,Trạng thái,Hiển thị,STK';
const row = 'DLTH-135,7.200.000.000,SH,"96,5",270,ĐB,Đặt cọc,Có,private';
const catalog = ['DLTH-135', 'LKTH-1', 'LKTH-2'];

test('King Park publishes only approved columns for unique matching visible lots', () => {
  const csv = [header, row, 'VN47-07,1', 'LKTH-1,2', 'LKTH-1,3', 'LKTH-2,4,,,,,,Không'].join('\n');
  const { units, matchedCount } = inventoryFromCSV(csv, catalog);
  assert.equal(matchedCount, 4);
  assert.deepEqual(Object.keys(units), ['DLTH-135']);
  assert.deepEqual(units['DLTH-135'], {
    code: 'DLTH-135', status: 'deposit', price: 7200000000, kind: 'Shophouse',
    area: 96.5, builtArea: 270, direction: 'Đông Bắc'
  });
});

test('King Park keeps the last good snapshot when its sheet fails', async t => {
  const memory = new Map();
  const storage = { get: key => memory.get(key), put: (key, value) => memory.set(key, value) };
  const env = { ASSETS: { fetch: async () => Response.json(catalog) } };
  const store = new CmsStore({ storage }, env);
  assert.deepEqual(await store.projectInventory('kingpark'), { configured: false, units: {}, syncedAt: null, stale: false, located: true });

  env.KINGPARK_SHEETS_ID = 'example-kingpark-sheet-id';
  env.KINGPARK_SHEETS_GID = '123';
  const sheet = t.mock.method(globalThis, 'fetch', async () => new Response(header + '\n' + row, { headers: { 'Content-Type': 'text/csv' } }));
  const [first, second] = await Promise.all([store.projectInventory('kingpark'), store.projectInventory('kingpark')]);
  assert.deepEqual(first, second);
  assert.deepEqual(Object.keys(first.units), ['DLTH-135']);
  assert.equal(sheet.mock.callCount(), 1);

  memory.get('kingpark_inventory').checkedAt = 0;
  sheet.mock.mockImplementation(async () => new Response('', { status: 502 }));
  const stale = await store.projectInventory('kingpark');
  assert.deepEqual(stale, { ...first, stale: true });

  env.KINGPARK_SHEETS_GID = '456';
  assert.deepEqual(await store.projectInventory('kingpark'), { configured: true, units: {}, syncedAt: null, stale: true, located: true });
});

test('Inventory routes keep sources, catalogs, and cached results separate by project', async t => {
  const memory = new Map();
  const storage = { get: key => memory.get(key), put: (key, value) => memory.set(key, value) };
  const sheetId = 'example-shared-workbook-id';
  const env = {
    PROJECT_INVENTORY_SHEETS: JSON.stringify({
      kingpark: { sheetId, gid: 0 }, vgp: { sheetId, gid: 12 }, oceanpark: { sheetId, gid: 15 }
    }),
    ASSETS: { fetch: async request => {
      const path = new URL(request.url).pathname;
      assert.match(path, /^\/inventory_codes_(?:kingpark|vgp)\.json$/);
      return Response.json(path.includes('kingpark') ? catalog : ['VN47-07']);
    } }
  };
  const store = new CmsStore({ storage }, env);
  const objects = new Set();
  env.CMS_STORE = { idFromName: name => name, get(name) { objects.add(name); return store; } };
  const sheet = t.mock.method(globalThis, 'fetch', async url => {
    const gid = new URL(url).searchParams.get('gid');
    const rows = { '0': row, '12': 'VN47-07,8200000000', '15': 'OP-12,6700000000' };
    return new Response(header + '\n' + rows[gid], { headers: { 'Content-Type': 'text/csv' } });
  });
  const get = path => worker.fetch(new Request('https://map.test/api/inventory/' + path), env);
  const [kingpark, vgp, oceanpark] = await Promise.all(['kingpark', 'vgp', 'oceanpark'].map(async project => (await get(project)).json()));
  assert.deepEqual(Object.keys(kingpark.units), ['DLTH-135']);
  assert.deepEqual(Object.keys(vgp.units), ['VN47-07']);
  assert.equal(oceanpark.located, false);
  assert.deepEqual(Object.keys(oceanpark.units), ['OP-12']);
  assert.deepEqual([...objects].sort(), ['kingpark-inventory', 'oceanpark-inventory', 'vgp-inventory']);
  assert.deepEqual(await (await get('vgp')).json(), vgp);
  assert.equal(sheet.mock.callCount(), 3);
  assert.equal((await get('unknown')).status, 404);
});
