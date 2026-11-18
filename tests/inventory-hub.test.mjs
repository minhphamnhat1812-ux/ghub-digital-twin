import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { InventoryHub, cleanProjects, cleanInventory, hubURL } from '../inventory-hub.mjs';
import seed from '../inventory_hub_seed.json' with { type: 'json' };
import worker, { CmsStore } from '../_worker.js';

const source = 'https://script.google.com/macros/s/EXAMPLE_deployment_id_01234567890/exec';
const unit = { code: 'A-01', price: 2500000000, status: 'available', area: 75, ext: { tower: 'A', ptgLink: 'https://drive.google.com/file/d/example/view', note: 'PRIVATE', phone: 'PRIVATE' } };
const catalog = { status: 'ok', projects: [{ slug: 'new_project-2', name: 'Dự án mới', total_units: 1, phone: 'PRIVATE', sourceId: 'PRIVATE' }] };
const snapshot = { configured: true, units: { 'A-01': unit }, syncedAt: '2026-11-18T03:00:00Z' };
function memory() {
  const map = new Map();
  const storage = { get: async key => structuredClone(map.get(key)), put: async (key, value) => map.set(key, structuredClone(value)), transaction: callback => callback(storage) };
  return { map, storage };
}
function environment() {
  const objects = new Map(), memories = new Map();
  const env = { ADMIN_USER: 'admin', ADMIN_PASS: 'example-password-1234', JWT_SECRET: 'example-signing-secret-at-least-32-characters', ASSETS: { fetch: async () => new Response('Not found', { status: 404 }) } };
  env.CMS_STORE = { idFromName: name => name, get(name) {
    if (!objects.has(name)) { const m = memory(); memories.set(name, m); objects.set(name, new CmsStore({ storage: m.storage }, env)); }
    return objects.get(name);
  } };
  return { env, memories };
}
test('Hub publishes only whitelisted fields and rejects invalid sources and prices', () => {
  assert.equal(hubURL(source), source);
  for (const url of ['http://localhost/exec', 'https://script.google.com.evil.test/macros/s/EXAMPLE_deployment_id_01234567890/exec', source + '?sheet=Link%20BH']) assert.throws(() => hubURL(url));
  assert.doesNotMatch(JSON.stringify(cleanProjects(catalog)), /PRIVATE|sourceId|phone/);
  assert.doesNotMatch(JSON.stringify(cleanInventory(snapshot)), /PRIVATE|phone|note/);
  assert.throws(() => cleanInventory({ ...snapshot, units: { 'A-01': { ...unit, price: -1 } } }));
  assert.throws(() => cleanInventory({ ...snapshot, units: { 'A-01': { ...unit, code: 'wrong' } } }));
  assert.throws(() => cleanProjects({ status:'ok', projects:[{slug:'__proto__',name:'bad'}] }));
});
test('Hub coalesces refreshes, keeps last good data during outages, and activates new projects', async () => {
  const { map, storage } = memory(); let calls = 0, fail = false;
  const hub = new InventoryHub(storage, {}, async url => { calls++; if (fail) return new Response('', { status: 503 }); return Response.json(new URL(url).searchParams.has('action') ? catalog : snapshot); });
  assert.equal((await hub.projects()).automatic, false);
  await hub.configure(source);
  assert.equal(calls, 2);
  assert.equal((await hub.projects()).projects[0].slug, 'new_project-2');
  await Promise.all([hub.inventory('new_project-2'), hub.inventory('new_project-2')]);
  assert.equal(calls, 2);
  map.get('hub_units_new_project-2').checkedAt = 0; fail = true;
  const stale = await hub.inventory('new_project-2');
  assert.equal(stale.stale, true); assert.equal(stale.units['A-01'].price, unit.price);
  await assert.rejects(hub.configure(source.replace('01234567890', '98765432100')));
  assert.equal(await hub.source(), source);
});
test('Seed reconciles 828 source rows, preserves 826 unambiguous units, and excludes conflicting prices', () => {
  assert.equal(seed.projects.length, 19);
  assert.equal(Object.values(seed.inventory).reduce((n,p) => n + Object.keys(p.units).length, 0), 826);
  assert.equal(seed.inventory.npttl.units['L4-69'], undefined);
  assert.ok(seed.inventory.alluvia.units['A2-BT13.06']); assert.ok(seed.inventory.alluvia.units['A2-BT16.09']);
  assert.equal(seed.inventory.alluvia.units['A2-BT13.0x'], undefined);
  for (const p of seed.projects) assert.equal(p.total_units, Object.keys(seed.inventory[p.slug].units).length);
  assert.doesNotMatch(JSON.stringify(seed), /Ghi chú|Nhóm [Zz]alo|SĐT|File ID nguồn|spreadsheet_url/);
});
test('Worker serves dynamic inventory, protects hub settings, and preserves manual edits through refresh and reset', async () => {
  const { env } = environment();
  const request = (path, options) => worker.fetch(new Request('https://web.test' + path, options), env);
  const projects = await (await request('/api/projects')).json();
  assert.equal(projects.projects.length, 32);
  assert.ok(projects.projects.some(p => p.slug === 'alumi' && p.url === '/bang-hang?project=alumi'));
  assert.equal((await request('/api/admin/inventory-hub')).status, 401);
  assert.equal((await request('/api/inventory/not-in-catalog')).status, 404);
  const original = await (await request('/api/inventory/alumi')).json();
  assert.equal(Object.keys(original.units).length, 81); assert.equal(original.located, false); assert.equal(original.automatic, false);
  const login = await (await request('/api/admin/auth', { method: 'POST', body: JSON.stringify({ username: env.ADMIN_USER, password: env.ADMIN_PASS }) })).json();
  const headers = { Authorization: 'Bearer ' + login.token };
  const code = Object.keys(original.units)[0];
  const edit = changes => request('/api/admin/save', { method: 'POST', headers, body: JSON.stringify({ action: 'update_inventory', payload: { project: 'alumi', code, changes } }) });
  assert.equal((await edit({ inventoryPrice: 1234567890, inventoryStatus: 'deposit' })).status, 200);
  const edited = await (await request('/api/inventory/alumi')).json(); assert.equal(edited.units[code].price, 1234567890); assert.equal(edited.units[code].status, 'deposit');
  assert.equal((await edit({ inventoryPrice: null, inventoryStatus: null })).status, 200);
  assert.equal((await (await request('/api/inventory/alumi')).json()).units[code].price, original.units[code].price);
  const bad = await request('/api/admin/save', { method:'POST', headers, body:JSON.stringify({action:'update_inventory',payload:{project:'unknown',code,changes:{inventoryPrice:1}}}) }); assert.equal(bad.status,400);
});
test('Apps Script API resolves legal codes, quarantines conflicts, and never exposes internal tabs', async () => {
  const header = Array(22).fill(''); header[1]='Mã dự án'; header[5]='Mã căn'; header[19]='Trạng thái';
  const row = (code, legal, price, status) => { const r=Array(22).fill(''); r[5]=code; r[6]=legal; r[15]=price; r[19]=status; return r; };
  const values = [header,row('L4-69','A.LK-04.69',1,'Thu hồi'),row('L4-69','A.LK-04.69',2,'Còn hàng'),row('A2-BT13.0x','A2-BT13.06',3,'Còn hàng'),row('A2-BT13.0x','A2-BT13.07',4,'Còn hàng')];
  const result = value => ({ setMimeType: () => value });
  const index = Array(19).fill('');index[1]='Public';index[14]='ALC';index[17]=4;index[8]='PRIVATE';
  const sheet = { getLastRow: () => values.length, getRange: () => ({ getValues: () => values }) };
  const context = { ContentService:{createTextOutput:result,MimeType:{JSON:'JSON'}},SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheetByName:name=>name==='Link BH'?{getLastRow:()=>2,getRange:()=>({getValues:()=>[index]})}:sheet})} };
  vm.runInNewContext(await readFile('scripts/inventory-hub-web-api.gs','utf8'),context);
  const data = JSON.parse(context.doGet({parameter:{format:'nguyentuyenbds',slug:'alluvia'}}));
  assert.deepEqual(Object.keys(data.units),['A2-BT13.06','A2-BT13.07']);
  assert.equal(JSON.parse(context.doGet({parameter:{sheet:'Link BH'}})).configured,false);
  const publicCatalog = context.doGet({parameter:{action:'projects'}});assert.doesNotMatch(publicCatalog,/PRIVATE|_sheet/);assert.equal(JSON.parse(publicCatalog).projects[0].total_units,2);
});
