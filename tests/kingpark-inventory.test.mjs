import assert from 'node:assert/strict';
import test from 'node:test';
import { CmsStore } from '../_worker.js';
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
  assert.deepEqual(await store.kingParkInventory(), { configured: false, units: {}, syncedAt: null, stale: false });

  env.KINGPARK_SHEETS_ID = 'example-kingpark-sheet-id';
  env.KINGPARK_SHEETS_GID = '123';
  const sheet = t.mock.method(globalThis, 'fetch', async () => new Response(header + '\n' + row, { headers: { 'Content-Type': 'text/csv' } }));
  const [first, second] = await Promise.all([store.kingParkInventory(), store.kingParkInventory()]);
  assert.deepEqual(first, second);
  assert.deepEqual(Object.keys(first.units), ['DLTH-135']);
  assert.equal(sheet.mock.callCount(), 1);

  memory.get('kingpark_inventory').checkedAt = 0;
  sheet.mock.mockImplementation(async () => new Response('', { status: 502 }));
  const stale = await store.kingParkInventory();
  assert.deepEqual(stale, { ...first, stale: true });

  env.KINGPARK_SHEETS_GID = '456';
  assert.deepEqual(await store.kingParkInventory(), { configured: true, units: {}, syncedAt: null, stale: true });
});
