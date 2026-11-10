import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { CmsStore } from '../_worker.js';
import { inventoryFromCSV, inventorySource } from '../inventory.mjs';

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
  assert.deepEqual([...objects].sort(), ['cms', 'kingpark-inventory', 'oceanpark-inventory', 'vgp-inventory']);
  assert.deepEqual(await (await get('vgp')).json(), vgp);
  assert.equal(sheet.mock.callCount(), 3);
  assert.equal((await get('unknown')).status, 404);
});

test('Masteri Grand Coast uses net area and falls back to the labeled TTS price', () => {
  const csv = [
    'Mã căn,Loại căn,DT tim tường (m2),DT thông thủy (m2),"Giá Full có VAT, KPBT\n(tạm tính)","TTS (tạm tính)\n(Đã bao gồm VAT+KPBT)",Tình trạng,Thưởng Sale',
    'C5L1-01-01,1BR+,"52,5","48,5",,4.500.000.000,CN VBTT,private',
    'C5L1-01-02,2BR,75,70,5.500.000.000,5.000.000.000,-,private'
  ].join('\n');
  const { units } = inventoryFromCSV(csv, ['C5L1-01-01', 'C5L1-01-02']);
  assert.deepEqual(units['C5L1-01-01'], {
    code: 'C5L1-01-01', status: 'listed', price: 4500000000, priceBasis: 'tts',
    area: 48.5, builtArea: null, kind: '1BR+', direction: ''
  });
  assert.equal(units['C5L1-01-02'].price, 5500000000);
  assert.equal(units['C5L1-01-02'].priceBasis, undefined);
});

test('A dedicated Sheet binding only overrides its own project', () => {
  const vgp = { sheetId: 'vgp-source', gid: '7' };
  const mgc = { sheetId: 'mgc-source', gid: '0' };
  const env = {
    PROJECT_INVENTORY_SHEETS: JSON.stringify({ vgp, mgc: vgp }),
    PROJECT_INVENTORY_SHEET_MGC: JSON.stringify(mgc)
  };
  assert.deepEqual(inventorySource(env, 'vgp'), vgp);
  assert.deepEqual(inventorySource(env, 'mgc'), mgc);
});

test('Authenticated inventory edits override Sheet values and can be reset', async t => {
  const memory = new Map();
  const storage = {
    get: key => memory.get(key), put: (key, value) => memory.set(key, value),
    transaction: callback => callback(storage)
  };
  const sheetId = 'example-editable-workbook-id';
  const env = {
    ADMIN_USER: 'admin', ADMIN_PASS: 'test-password-only', JWT_SECRET: 'test-key-not-used-outside-local-tests-12345678',
    PROJECT_INVENTORY_SHEET_KINGPARK: JSON.stringify({ sheetId, gid: '0' }),
    ASSETS: { fetch: async () => Response.json(catalog) }
  };
  const object = new CmsStore({ storage }, env);
  env.CMS_STORE = { idFromName: name => name, get: () => object };
  t.mock.method(globalThis, 'fetch', async () => new Response(header + '\n' + row, { headers: { 'Content-Type': 'text/csv' } }));
  const get = () => worker.fetch(new Request('https://map.test/api/inventory/kingpark'), env).then(response => response.json());
  const post = (path, body, token) => worker.fetch(new Request('https://map.test' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: JSON.stringify(body)
  }), env);
  const save = (changes, token) => post('/api/admin/save', {
    action: 'update_inventory', payload: { project: 'kingpark', code: 'DLTH-135', changes }
  }, token);
  assert.equal((await save({ inventoryPrice: 100 })).status, 401);
  const { token } = await (await post('/api/admin/auth', { username: env.ADMIN_USER, password: env.ADMIN_PASS })).json();
  assert.ok(token);
  assert.equal((await save({ inventoryPrice: -2 }, token)).status, 400);
  assert.equal((await save({ inventoryPrice: 7100000000, inventoryStatus: 'sold' }, token)).status, 200);
  const edited = (await get()).units['DLTH-135'];
  assert.equal(edited.price, 7100000000);
  assert.equal(edited.status, 'sold');
  assert.equal(edited.priceBasis, 'manual');
  assert.equal((await save({ inventoryPrice: null, inventoryStatus: null }, token)).status, 200);
  const restored = (await get()).units['DLTH-135'];
  assert.equal(restored.price, 7200000000);
  assert.equal(restored.status, 'deposit');
});
