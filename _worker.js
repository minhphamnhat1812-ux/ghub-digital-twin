/** Cloudflare Workers API. All mutations are authenticated and committed atomically. */
import initialCmsState from './cms_db.json' with { type: 'json' };
import { inventorySource, readGoogleInventory, unlocatedProjects } from './inventory.mjs';
import { InventoryHub, validSlug } from './inventory-hub.mjs';
import { verifyBackupOIDC } from './oidc.mjs';
import { encryptBackup, decryptBackup } from './operations.mjs';
import projectCatalog from './project_catalog.json' with { type: 'json' };
const encoder = new TextEncoder();
const PROJECTS = new Set(['vinhomes', 'mgc', 'hsg', 'lep', 'parkland', 'cityon', 'alluvia', 'vgg', 'vgp', 'magnolia', 'kingpark', 'hvb', 'vhhl', 'maison']);
const INVENTORY_PROJECTS = new Set([...PROJECTS, 'oceanpark']);
const ACTIONS = new Set(['update_unit', 'update_inventory', 'bulk_inventory', 'bulk_units', 'save_pin', 'delete_pin', 'update_project']);
const MAX_BODY = 1024 * 1024;

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin'
  } });
}
function configured(env) {
  return typeof env.ADMIN_USER === 'string' && env.ADMIN_USER.length > 0 &&
    typeof env.ADMIN_PASS === 'string' && env.ADMIN_PASS.length >= 12 &&
    typeof env.JWT_SECRET === 'string' && env.JWT_SECRET.length >= 32;
}
function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function encode(data) { return base64url(encoder.encode(JSON.stringify(data))); }
function decode(data) {
  return Uint8Array.from(atob(data.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
}
async function jwtKey(secret, usage) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}
async function signJWT(payload, secret) {
  const data = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}`;
  const signature = await crypto.subtle.sign('HMAC', await jwtKey(secret, 'sign'), encoder.encode(data));
  return `${data}.${base64url(new Uint8Array(signature))}`;
}
async function verifyJWT(token, secret) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, signature] = parts;
    if (JSON.parse(new TextDecoder().decode(decode(header))).alg !== 'HS256') return null;
    if (!await crypto.subtle.verify('HMAC', await jwtKey(secret, 'verify'), decode(signature), encoder.encode(`${header}.${body}`))) return null;
    const payload = JSON.parse(new TextDecoder().decode(decode(body)));
    if (payload.role !== 'admin' || typeof payload.sub !== 'string' || !Number.isFinite(payload.exp) || payload.exp <= Date.now() / 1000) return null;
    return payload;
  } catch { return null; }
}
async function equal(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', encoder.encode(s))));
  let difference = 0;
  const xx = new Uint8Array(x), yy = new Uint8Array(y);
  for (let i = 0; i < xx.length; i++) difference |= xx[i] ^ yy[i];
  return difference === 0;
}
function record(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function safeTree(value, depth = 0) {
  if (depth > 8) throw new ApiError(400, 'Dữ liệu lồng quá nhiều cấp.');
  if (typeof value === 'string' && (value.length > 10000 || /[<>]/.test(value))) throw new ApiError(400, 'Văn bản quá dài hoặc chứa mã HTML.');
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new ApiError(400, 'Khóa dữ liệu không hợp lệ.');
      if (key === 'ciphertext' && typeof child === 'string' && child.length <= 4 * MAX_BODY && /^[A-Za-z0-9+/=]+$/.test(child)) continue;
      safeTree(child, depth + 1);
    }
  }
}
async function bodyJson(request, limit = MAX_BODY) {
  if (Number(request.headers.get('Content-Length')) > limit) throw new ApiError(413, 'Dữ liệu tối đa 1 MiB.');
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, 'Thiếu nội dung JSON.');
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel(); throw new ApiError(413, 'Dữ liệu tối đa 1 MiB.'); }
    chunks.push(value);
  }
  const buffer = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { buffer.set(chunk, offset); offset += chunk.length; }
  let value;
  try { value = JSON.parse(new TextDecoder().decode(buffer)); } catch { throw new ApiError(400, 'JSON không hợp lệ.'); }
  if (!record(value)) throw new ApiError(400, 'Nội dung phải là một đối tượng JSON.');
  safeTree(value);
  return value;
}
function identifier(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_. -]{1,100}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
}
function validateMutation(action, payload, dynamicProjects = []) {
  if (!ACTIONS.has(action) || !record(payload)) throw new ApiError(400, 'Hành động hoặc dữ liệu không hợp lệ.');
  const projects = ['update_inventory', 'bulk_inventory', 'update_project'].includes(action) ? new Set([...INVENTORY_PROJECTS, ...dynamicProjects.filter(validSlug)]) : PROJECTS;
  if (action !== 'delete_pin' && action !== 'save_pin' && !projects.has(payload.project)) throw new ApiError(400, 'Dự án không hợp lệ.');
  function changes(value) {
    if (!record(value) || Object.keys(value).length === 0) throw new ApiError(400, 'Thiếu dữ liệu cập nhật.');
    if (value.status !== undefined && !['available', 'deposit', 'sold', 'booking', 'locked', 'unavailable', 'none'].includes(value.status)) throw new ApiError(400, 'Trạng thái không hợp lệ.');
  }
  if (action === 'update_unit') {
    if (!identifier(payload.code)) throw new ApiError(400, 'Mã căn không hợp lệ.');
    changes(payload.changes);
  }
  if (action === 'update_inventory') {
    const { code, changes: fields } = payload;
    if (typeof code !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_. /-]{0,99}$/.test(code) || !identifier(code.replace(/\//g, '-'))) throw new ApiError(400, 'Mã căn không hợp lệ.');
    if (!record(fields) || !Object.keys(fields).length || Object.keys(fields).some(key => !['inventoryPrice', 'inventoryStatus'].includes(key))) throw new ApiError(400, 'Dữ liệu Quỹ căn không hợp lệ.');
    if (fields.inventoryPrice != null && (!Number.isSafeInteger(fields.inventoryPrice) || fields.inventoryPrice < 0)) throw new ApiError(400, 'Giá phải là số nguyên VNĐ từ 0 trở lên.');
    if (fields.inventoryStatus != null && !['listed', 'available', 'deposit', 'sold', 'locked', 'none'].includes(fields.inventoryStatus)) throw new ApiError(400, 'Trạng thái không hợp lệ.');
  }
  if (action === 'bulk_inventory') {
    if (!record(payload.updates) || !Object.keys(payload.updates).length || Object.keys(payload.updates).length > 1000) throw new ApiError(400, 'Mỗi lần cập nhật từ 1 đến 1000 căn.');
    for (const [code, changes] of Object.entries(payload.updates)) validateMutation('update_inventory', { project: payload.project, code, changes }, dynamicProjects);
  }
  if (action === 'bulk_units') {
    if (!record(payload.updates) || !Object.keys(payload.updates).length || Object.keys(payload.updates).length > 1000) throw new ApiError(400, 'Mỗi lần cập nhật từ 1 đến 1000 căn.');
    for (const [code, value] of Object.entries(payload.updates)) {
      if (!identifier(code)) throw new ApiError(400, 'Mã căn không hợp lệ.');
      changes(value);
    }
  }
  if (action === 'delete_pin' && !identifier(payload.id)) throw new ApiError(400, 'Mã điểm ghim không hợp lệ.');
  if (action === 'save_pin') {
    const pin = payload.pin;
    if (!record(pin) || !identifier(pin.id) || !(PROJECTS.has(pin.project) || pin.project === 'all') || typeof pin.title !== 'string' || !pin.title.trim()) throw new ApiError(400, 'Thông tin điểm ghim không hợp lệ.');
    if (!Number.isFinite(Number(pin.lng)) || Math.abs(Number(pin.lng)) > 180 || !Number.isFinite(Number(pin.lat)) || Math.abs(Number(pin.lat)) > 90) throw new ApiError(400, 'Tọa độ điểm ghim không hợp lệ.');
    if (pin.color && !/^#[0-9a-f]{6}$/i.test(pin.color)) throw new ApiError(400, 'Màu điểm ghim không hợp lệ.');
  }
  if (action === 'update_project' && (!record(payload.info) || ['title', 'subtitle', 'badge'].some(key => payload.info[key] !== undefined && typeof payload.info[key] !== 'string'))) throw new ApiError(400, 'Thông tin dự án không hợp lệ.');
}
function defaultState() {
  return { version: '2.1.0', revision: 0, updatedAt: new Date(0).toISOString(), units: {}, towers: {}, projects: {}, zones: {}, customPins: [], auditLog: [] };
}
function publicState(state) {
  const pick = (value, fields) => Object.fromEntries(fields.filter(key => Object.hasOwn(value || {}, key) && (value[key] === null || ['string', 'number', 'boolean'].includes(typeof value[key]))).map(key => [key, value[key]]));
  const priceFields = ['price_tts', 'price_ttc', 'price_vay70', 'price_vay50', 'giaTTS', 'giaTTC', 'giaVay70', 'giaVay50'];
  const unitFields = ['status', 'av', 'inStock', 'tower', 'zone', 'kind', 'type', 'unitType', 'unitTypeLabel', 'area', 'areaNet', 'areaGross', 'areaUseable', 'areaCarpet', 'direction', 'bearing', 'views', 'layoutImg', 'price', 'priceFullVAT', ...priceFields, 'updatedAt'];
  const units = {};
  for (const [project, entries] of Object.entries(state.units || {})) {
    if (!PROJECTS.has(project) || !record(entries)) continue;
    units[project] = {};
    for (const [code, changes] of Object.entries(entries)) {
      if (!identifier(code) || !record(changes)) continue;
      const unit = pick(changes, unitFields);
      if (record(changes.prices)) unit.prices = pick(changes.prices, priceFields);
      units[project][code] = unit;
    }
  }
  const projects = {};
  for (const [key, value] of Object.entries(state.projects || {})) if (PROJECTS.has(key)) projects[key] = pick(value, ['title', 'subtitle', 'badge']);
  return {
    version: state.version,
    revision: state.revision || 0,
    updatedAt: state.updatedAt,
    units,
    projects,
    customPins: (state.customPins || []).map(pin => pick(pin, ['id', 'project', 'title', 'category', 'desc', 'color', 'lng', 'lat', 'zoom', 'pitch', 'bearing']))
  };
}
function inventoryOverrides(entries) {
  const overrides = Object.create(null);
  const statuses = { available: 'available', deposit: 'deposit', deposited: 'deposit', sold: 'sold',
    locked: 'locked', booking: 'locked', none: 'none', unavailable: 'none', listed: 'listed' };
  for (const [code, unit] of Object.entries(entries || {})) {
    const row = {};
    const status = Object.hasOwn(unit, 'inventoryStatus') ? unit.inventoryStatus : unit.status;
    if (Object.hasOwn(statuses, status)) row.status = statuses[status];
    if (Object.hasOwn(unit, 'inventoryPrice')) {
      if (Number.isSafeInteger(unit.inventoryPrice) && unit.inventoryPrice >= 0) {
        row.price = unit.inventoryPrice;
        row.priceBasis = 'manual';
      }
    } else {
      const raw = unit.price_tts ?? unit.priceFullVAT ?? unit.price;
      if (raw !== undefined && raw !== null && raw !== '' && Number.isFinite(Number(raw)) && Number(raw) >= 0) {
        row.price = unit.price_tts == null && unit.priceFullVAT == null && Number(raw) < 10000 ? Number(raw) * 1e9 : Number(raw);
        row.priceBasis = unit.price_tts == null ? 'manual' : 'tts';
      }
    }
    if (Object.keys(row).length) overrides[code] = row;
  }
  return overrides;
}

function mutate(state, action, payload, user) {
  state.units ||= {};
  state.projects ||= {};
  state.customPins ||= [];
  state.auditLog ||= [];
  const now = new Date().toISOString();
  const { project } = payload;
  let target = project;
  if (['update_unit', 'update_inventory', 'bulk_inventory', 'bulk_units'].includes(action)) {
    state.units[project] ||= {};
    const updates = ['bulk_units', 'bulk_inventory'].includes(action) ? payload.updates : { [payload.code]: payload.changes };
    for (const [code, changes] of Object.entries(updates)) state.units[project][code] = { ...state.units[project][code], ...changes, updatedAt: now };
    target = `${project}:${Object.keys(updates).join(',')}`.slice(0, 500);
  } else if (action === 'save_pin') {
    const pin = { ...payload.pin, lng: Number(payload.pin.lng), lat: Number(payload.pin.lat) };
    const index = state.customPins.findIndex(p => p.id === pin.id);
    if (index < 0) state.customPins.push(pin); else state.customPins[index] = pin;
    target = pin.id;
  } else if (action === 'delete_pin') {
    state.customPins = state.customPins.filter(p => p.id !== payload.id);
    target = payload.id;
  } else if (action === 'update_project') {
    state.projects[project] = { ...state.projects[project], ...payload.info };
  }
  state.updatedAt = now;
  state.auditLog.unshift({ user, action, target, time: now });
  state.auditLog = state.auditLog.slice(0, 100);
  return state;
}
function parseInventorySheetLink(value) {
  let url;
  try { url = typeof value === 'string' && value.length <= 2048 ? new URL(value.trim()) : null; } catch {}
  const match = url?.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,100})(?:\/(?:edit|view|preview))?\/?$/);
  const gid = url?.searchParams.get('gid') ?? new URLSearchParams(url?.hash.slice(1)).get('gid') ?? '0';
  if (!match || url.origin !== 'https://docs.google.com' || url.username || url.password || !/^\d{1,16}$/.test(gid)) {
    throw new ApiError(400, 'Hãy dán liên kết Google Sheets của tab bảng hàng (docs.google.com/spreadsheets/d/…).');
  }
  return { sheetId: match[1], gid };
}

const upstreamInventoryProjects = new Set(['vinhomes', 'hvb']);

const sameSheet = (first, second) => first?.sheetId === second?.sheetId && first?.gid === second?.gid;

async function initialState() {
  const seed = structuredClone(initialCmsState);
  delete seed.cloudConfig;
  return { ...defaultState(), ...seed };
}

/** A single SQLite-backed Durable Object serializes read/modify/write transactions. */
export class CmsStore {
  constructor(context, env) {
    this.context = context;
    this.storage = context.storage;
    this.env = env;
    this.attempts = new Map();
    this.inventoryRefreshes = new Map();
    this.hub = new InventoryHub(this.storage, env, undefined, context.waitUntil ? promise => context.waitUntil(promise) : null);
  }
  async inventorySourceInfo(project) {
    const saved = await this.storage.get(project + '_inventory_source');
    const source = saved || inventorySource(this.env, project);
    return {
      source,
      origin: saved ? 'admin' : source ? 'cloudflare' : null
    };
  }
  async projectInventory(project, useHub = false) {
    if (!INVENTORY_PROJECTS.has(project) && !(useHub && validSlug(project))) throw new ApiError(404, 'Dự án không tồn tại.');
    const { source } = await this.inventorySourceInfo(project);
    if (!source && useHub) {
      const response = await store(this.env, { operation: 'hub_inventory', project }, 'inventory-hub');
      if (!response.ok) throw new ApiError(503, 'Chưa đọc được nguồn tổng.');
      const snapshot = await response.json();
      // Match only unique exact normalized codes to geometry; keep unlocated units visible.
      const asset = await this.env.ASSETS.fetch(new Request(`https://assets.internal/inventory_codes_${project}.json`));
      const codes = asset.ok ? await asset.json() : [];
      const normalize = value => String(value).toUpperCase().replace(/[^A-Z0-9]/g, '');
      const byKey = new Map();
      for (const code of Array.isArray(codes) ? codes : []) {
        const key = normalize(code);
        byKey.set(key, byKey.has(key) ? null : code);
      }
      const entries = Object.values(snapshot.units || {});
      const counts = new Map();
      for (const unit of entries) { const key = normalize(unit.code); counts.set(key, (counts.get(key) || 0) + 1); }
      const units = Object.create(null);
      for (const unit of entries) {
        const key = normalize(unit.code);
        const code = counts.get(key) === 1 && byKey.get(key);
        units[code || unit.code] = { ...unit, code: code || unit.code, located: !!code };
      }
      return { ...snapshot, units, located: Object.values(units).some(unit => unit.located) };
    }
    if (this.context.waitUntil) {
      const previous = await this.storage.get(source ? project + '_inventory' : project + '_upstream_inventory');
      const matches = source ? sameSheet(previous, source) : upstreamInventoryProjects.has(project);
      if (matches && previous?.snapshot?.configured) {
        if (Date.now() - previous.checkedAt < 60000) return { ...previous.snapshot, refreshing: false };
        const key = 'background:' + project;
        if (!this.inventoryRefreshes.has(key)) {
          const job = this.refreshInventory(project, source).catch(() => console.warn({ event: 'sheet_refresh_failed', project })).finally(() => this.inventoryRefreshes.delete(key));
          this.inventoryRefreshes.set(key, job); this.context.waitUntil(job);
        }
        return { ...previous.snapshot, stale: true, refreshing: true };
      }
    }
    const requestKey = source ? project + ':' + source.sheetId + ':' + source.gid : project;
    if (!this.inventoryRefreshes.has(requestKey)) {
      this.inventoryRefreshes.set(requestKey, this.refreshInventory(project, source).finally(() => this.inventoryRefreshes.delete(requestKey)));
    }
    return this.inventoryRefreshes.get(requestKey);
  }
  async loadInventory(project, source) {
    let codes = null;
    const located = INVENTORY_PROJECTS.has(project) && !unlocatedProjects.has(project);
    if (located) {
      const asset = await this.env.ASSETS.fetch(new Request(`https://assets.internal/inventory_codes_${project}.json`));
      if (!asset.ok) throw new Error('Thiếu danh mục mã căn của dự án.');
      codes = await asset.json();
      if (!Array.isArray(codes) || !codes.length) throw new Error('Danh mục mã căn trống.');
    }
    const result = await readGoogleInventory(source, codes);
    if (located && result.sourceCount && !result.matchedCount) throw new Error('Mã căn trong tab không khớp với sa bàn dự án này.');
    const fetchedAt = new Date().toISOString();
    return { configured: true, units: result.units, syncedAt: fetchedAt, fetchedAt, lastGoodAt: fetchedAt, sourceUpdatedAt: null, stale: false, located };
  }
  async refreshInventory(project, source) {
    const located = INVENTORY_PROJECTS.has(project) && !unlocatedProjects.has(project);
    const empty = { units: {}, syncedAt: null, stale: false, located };
    if (!source && upstreamInventoryProjects.has(project)) {
      return this.refreshUpstreamInventory(project, empty);
    }
    if (!source) return { ...empty, configured: false };
    const key = project + '_inventory';
    const previous = await this.storage.get(key);
    const sameSource = sameSheet(previous, source);
    if (sameSource && Date.now() - previous.checkedAt < 60000) return { ...previous.snapshot, located };
    const checkedAt = Date.now();
    let snapshot;
    try {
      snapshot = await this.loadInventory(project, source);
    } catch {
      snapshot = { ...(sameSource ? previous.snapshot : empty), configured: true, stale: true, located };
    }
    await this.storage.transaction(async txn => {
      const activeSource = await txn.get(project + '_inventory_source') || inventorySource(this.env, project);
      const latest = await txn.get(key);
      if (sameSheet(activeSource, source) && !(latest?.checkedAt > checkedAt)) {
        await txn.put(key, { ...source, checkedAt, snapshot });
      }
    });
    return snapshot;
  }
  async refreshUpstreamInventory(project, empty) {
    const key = project + '_upstream_inventory';
    const previous = await this.storage.get(key);
    const checkedAt = Date.now();
    if (previous && checkedAt - previous.checkedAt < 60000) return previous.snapshot;
    let snapshot;
    try {
      const response = await fetch(`https://map.phamduyluc.com/api/inventory/${project}`, { signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error('Không đọc được quỹ căn nguồn.');
      const data = await response.json();
      if (!data.configured || !data.units) throw new Error('Quỹ căn nguồn chưa sẵn sàng.');
      snapshot = { ...empty, configured: true, units: data.units, syncedAt: data.syncedAt, stale: !!data.stale };
    } catch {
      snapshot = { ...(previous?.snapshot || empty), configured: true, stale: true };
    }
    await this.storage.put(key, { checkedAt, snapshot });
    return snapshot;
  }
  async saveInventorySource(project, sheetUrl) {
    const source = parseInventorySheetLink(sheetUrl);
    const key = project + '_inventory_source';
    const existing = await this.storage.get(key);
    let snapshot;
    try {
      snapshot = await this.loadInventory(project, source);
    } catch (error) {
      const message = error instanceof TypeError || error.name === 'TimeoutError'
        ? 'Không tải được tab Google Sheets. Hãy kiểm tra quyền xem và thử lại.' : error.message;
      throw new ApiError(422, message);
    }
    await this.storage.transaction(async txn => {
      const latest = await txn.get(key);
      if (!sameSheet(latest, existing)) throw new ApiError(409, 'Nguồn vừa được cập nhật ở nơi khác. Hãy tải lại trang.');
      await txn.put(key, source);
      await txn.put(project + '_inventory', { ...source, checkedAt: Date.now(), snapshot });
    });
    return { ok: true, source, origin: 'admin', count: Object.keys(snapshot.units).length, syncedAt: snapshot.syncedAt };
  }
  async fetch(request) {
    try {
      const input = await request.json();
      if (input.operation === 'audit') {
        const options = { prefix: 'audit_', reverse: true, limit: input.limit };
        if (input.before) options.end = 'audit_' + String(input.before).padStart(12,'0');
        const entries = [...(await this.storage.list(options)).values()];
        return json({ ok: true, entries, nextBefore: entries.length === input.limit ? entries.at(-1).revision : null });
      }
      if (input.operation === 'health') { const state = await this.storage.get('cms_state'); return json({ ok: true, revision: state?.revision || 0, updatedAt: state?.updatedAt || null }); }
      if (input.operation === 'backup_part') {
        if (input.part === 'cms') return json({ state: await this.storage.get('cms_state') || await initialState() });
        if (input.part === 'hub') return json({ source: await this.hub.source() });
        return json({ source: (await this.inventorySourceInfo(input.part)).source });
      }
      if (input.operation === 'restore_part') {
        await this.storage.transaction(async txn => {
          if (input.part === 'cms') {
            const current = await txn.get('cms_state') || await initialState();
            if (input.expectedRevision !== (current.revision || 0)) throw new ApiError(409, 'Bản sửa đổi đã thay đổi.');
            const restored = input.value.state;
            if (!record(restored) || !record(restored.units) || !Array.isArray(restored.customPins) || encoder.encode(JSON.stringify(restored)).length > 1500000) throw new ApiError(400, 'Bản sao lưu không hợp lệ.');
            safeTree(restored);
            restored.revision = (current.revision || 0) + 1;
            restored.updatedAt = new Date().toISOString();
            restored.auditLog = [{ action: 'restore', user: input.user, target: 'cms', time: restored.updatedAt }, ...(current.auditLog || [])].slice(0, 100);
            await txn.put('cms_state', restored);
          } else throw new ApiError(400, 'Chỉ khôi phục CMS bằng thao tác này; nguồn đồng bộ cần xác thực lại.');
        });
        return json({ ok: true });
      }
      if (input.operation === 'hub_projects') return json(await this.hub.projects());
      if (input.operation === 'hub_inventory') return json(await this.hub.inventory(input.project));
      if (input.operation === 'hub_source') return json({ ok: true, url: await this.hub.source(), ...await this.hub.projects() });
      if (input.operation === 'save_hub_source') {
        try { return json(await this.hub.configure(input.url)); }
        catch (error) { throw new ApiError(422, 'Không kết nối được nguồn tổng. ' + (error.message.includes('Hãy nhập URL') ? error.message : 'Kiểm tra URL /exec và quyền truy cập ứng dụng web.')); }
      }
      if (input.operation === 'project_inventory') return json(await this.projectInventory(input.project, input.useHub));
      if (input.operation === 'inventory_source') return json({ ok: true, ...await this.inventorySourceInfo(input.project) });
      if (input.operation === 'save_inventory_source') return json(await this.saveInventorySource(input.project, input.sheetUrl));
      if (input.operation === 'inventory_overrides') {
        const state = await this.storage.get('cms_state') || await initialState();
        return json(inventoryOverrides(state.units?.[input.project]));
      }
      if (input.operation === 'login_attempt') {
        const now = Date.now();
        for (const [key, entry] of this.attempts) if (entry.until <= now) this.attempts.delete(key);
        const entry = this.attempts.get(input.ip) || { count: 0, until: now + 60000 };
        entry.count++;
        if (this.attempts.size >= 5000 && !this.attempts.has(input.ip)) return json({ ok: false }, 429);
        this.attempts.set(input.ip, entry);
        return json({ ok: entry.count <= 15 }, entry.count <= 15 ? 200 : 429);
      }
      const seed = (await this.storage.get('cms_state')) ? null : await initialState(this.env, request);
      return await this.storage.transaction(async txn => {
        let state = await txn.get('cms_state') || seed || defaultState();
        if (input.operation === 'write') {
          if ((this.env.REQUIRE_REVISION === '1' || input.expectedRevision !== undefined) && input.expectedRevision !== (state.revision || 0)) throw new ApiError(409, 'Dữ liệu đã thay đổi ở phiên khác. Hãy tải lại trước khi lưu.');
          validateMutation(input.action, input.payload, input.dynamicProjects);
          safeTree(input.payload);
          state = mutate(state, input.action, input.payload, input.user);
          state.revision = (state.revision || 0) + 1;
          if (encoder.encode(JSON.stringify(state)).length > 1500000) throw new ApiError(413, 'Dữ liệu CMS vượt dung lượng 1.5 MB.');
          await txn.put('cms_state', state);
          await txn.put('audit_' + String(state.revision).padStart(12, '0'), { ...state.auditLog[0], revision: state.revision });
        }
        return json({ ok: true, state, updatedAt: state.updatedAt });
      });
    } catch (error) {
      return json({ ok: false, error: error.status ? error.message : 'Không thể lưu dữ liệu. Vui lòng thử lại.' }, error.status || 503);
    }
  }
}
function store(env, operation, name = 'cms') {
  if (!env.CMS_STORE) throw new ApiError(503, 'Chưa cấu hình lưu trữ CMS_STORE. Dữ liệu chưa được lưu.');
  const stub = env.CMS_STORE.get(env.CMS_STORE.idFromName(name));
  return stub.fetch(new Request('https://cms.internal/', { method: 'POST', body: JSON.stringify(operation) }));
}
async function hubCatalog(env) {
  if (!env.CMS_STORE) return { projects: [], automatic: false, stale: true };
  const response = await store(env, { operation: 'hub_projects' }, 'inventory-hub');
  if (!response.ok) throw new ApiError(503, 'Danh mục bảng hàng tạm thời không sẵn sàng.');
  return response.json();
}
async function createBackup(env) {
        const cms = await (await store(env, { operation: 'backup_part', part: 'cms' })).json();
        const hub = await (await store(env, { operation: 'backup_part', part: 'hub' }, 'inventory-hub')).json();
        const catalog = await hubCatalog(env);
        const projects = [...new Set([...INVENTORY_PROJECTS, ...catalog.projects.map(p => p.slug)])];
        const sources = {};
        // Bounded batches avoid exhausting the per-request simultaneous connection limit.
        for (let i = 0; i < projects.length; i += 4) await Promise.all(projects.slice(i, i + 4).map(async project => {
          sources[project] = await (await store(env, { operation: 'backup_part', part: project }, project + '-inventory')).json();
        }));
        return json({ ok: true, ...await encryptBackup({ cms, hub, sources, release: env.RELEASE_ID || 'development' }, env.BACKUP_KEY, env.SITE_ID || 'bando') });
}
const handler = {
  async fetch(request, env) {
    try {
      const path = new URL(request.url).pathname.replace(/\/+$/, '') || '/';
      if (path === '/api/health/live') return json({ ok: true, site: env.SITE_ID || 'bando', release: env.RELEASE_ID || 'development' });
      if (path === '/api/health/ready') {
        const response = await store(env, { operation: 'health' });
        return json({ ok: response.ok, persistent: !!env.CMS_STORE, release: env.RELEASE_ID || 'development' }, response.ok ? 200 : 503);
      }
      if (path === '/api/ops/backup') {
        if (request.method !== 'GET' || !((env.OPS_KEY && await equal(request.headers.get('Authorization'), 'Bearer ' + env.OPS_KEY)) || await verifyBackupOIDC((request.headers.get('Authorization') || '').replace(/^Bearer /,''), env))) throw new ApiError(401, 'Không có quyền sao lưu.');
        return createBackup(env);
      }
      if (['/cms_db.json', '/cms_state.js'].includes(path)) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
      if (!path.startsWith('/api/') && path !== '/api') return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { Allow: path.startsWith('/api/admin/inventory/') ? 'GET, PUT, OPTIONS' : 'GET, POST, OPTIONS' } });
      const inventoryProject = path.match(/^\/api\/inventory\/([a-z][a-z0-9_-]{0,63})$/)?.[1];
      const adminInventoryProject = path.match(/^\/api\/admin\/inventory\/([a-z][a-z0-9_-]{0,63})$/)?.[1];
      const hubAdmin = path === '/api/admin/inventory-hub';
      const known = ['/api/status', '/api/cms', '/api/cms/state', '/api/admin/auth', '/api/admin/save', '/api/admin/session', '/api/projects', '/api/admin/inventory-hub', '/api/admin/unit', '/api/admin/audit', '/api/admin/backup', '/api/admin/restore'];
      const targetProject = inventoryProject || adminInventoryProject;
      let hub;
      // Existing dedicated sources stay independent of the hub's availability and latency.
      if ((inventoryProject && !inventorySource(env, inventoryProject)) || (targetProject && !INVENTORY_PROJECTS.has(targetProject)) || path === '/api/projects') hub = await hubCatalog(env);
      const hubProject = hub?.projects.some(p => p.slug === targetProject);
      if (inventoryProject && !INVENTORY_PROJECTS.has(inventoryProject) && !hubProject && hub?.automatic && hub?.refreshing) return json({ configured: false, units: {}, stale: true, refreshing: true, pending: true, syncedAt: null }, 202);
      if (!(INVENTORY_PROJECTS.has(targetProject) || hubProject || known.includes(path))) throw new ApiError(404, 'Endpoint API không tồn tại.');
      const allowed = adminInventoryProject || hubAdmin ? ['GET', 'PUT'] : ['/api/admin/auth', '/api/admin/save', '/api/admin/restore'].includes(path) ? ['POST'] : ['GET'];
      if (!allowed.includes(request.method)) {
        const methods = allowed.join(', ');
        const response = json({ ok: false, error: `Sử dụng phương thức ${methods}.` }, 405);
        response.headers.set('Allow', methods);
        return response;
      }
      if (inventoryProject) {
        const [sheet, edits] = await Promise.all([
          store(env, { operation: 'project_inventory', project: inventoryProject, useHub: !!hubProject }, inventoryProject + '-inventory'),
          store(env, { operation: 'inventory_overrides', project: inventoryProject })
        ]);
        if (!sheet.ok) return sheet;
        if (!edits.ok) return edits;
        const [snapshot, overrides] = await Promise.all([sheet.json(), edits.json()]);
        for (const [code, unit] of Object.entries(snapshot.units)) {
          if (Object.hasOwn(overrides, code)) snapshot.units[code] = { ...unit, ...overrides[code] };
        }
        return json({ ...snapshot, overrides });
      }
      if (path === '/api/projects') {
        const projects = new Map(projectCatalog.map(p => [p.slug, p]));
        for (const item of hub.projects) projects.set(item.slug, { ...projects.get(item.slug), ...item,
          title: item.name, url: projects.get(item.slug)?.url || '/bang-hang?project=' + encodeURIComponent(item.slug), inventoryUrl: '/bang-hang?project=' + encodeURIComponent(item.slug), inventory: true });
        if (env.CMS_STORE) {
          const response = await store(env, { operation: 'read' });
          if (response.ok) {
            const saved = (await response.json()).state?.projects || {};
            for (const [slug, item] of projects) if (typeof saved[slug]?.title === 'string' && saved[slug].title.trim()) item.title = saved[slug].title;
          }
        }
        return json({ ok: true, projects: [...projects.values()], automatic: hub.automatic, stale: hub.stale });
      }
      if (path === '/api/admin/auth') {
        if (!configured(env)) throw new ApiError(503, 'Chưa cấu hình tài khoản quản trị trên máy chủ.');
        if (env.CMS_STORE) {
          const limit = await store(env, { operation: 'login_attempt', ip: request.headers.get('CF-Connecting-IP') || 'local' });
          if (!limit.ok) throw new ApiError(429, 'Quá nhiều lần đăng nhập. Vui lòng đợi một phút.');
        }
        const { username, password } = await bodyJson(request);
        const [userOk, passOk] = await Promise.all([equal(username, env.ADMIN_USER), equal(password, env.ADMIN_PASS)]);
        if (!userOk || !passOk) throw new ApiError(401, 'Tên đăng nhập hoặc mật khẩu không chính xác.');
        const now = Math.floor(Date.now() / 1000);
        const token = await signJWT({ sub: username, role: 'admin', iat: now, exp: now + 28800 }, env.JWT_SECRET);
        return json({ ok: true, token, username, expiresIn: 28800 });
      }
      let admin = null;
      if (configured(env)) admin = await verifyJWT((request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''), env.JWT_SECRET);
      if (path === '/api/admin/audit') {
        if (!admin) throw new ApiError(401, 'Phiên đăng nhập không hợp lệ.');
        const params = new URL(request.url).searchParams;
        const limit = Number(params.get('limit') || 100), before = params.has('before') ? Number(params.get('before')) : null;
        if (!Number.isInteger(limit) || limit < 1 || limit > 100 || (before !== null && (!Number.isSafeInteger(before) || before < 1))) throw new ApiError(400, 'Tham số lịch sử không hợp lệ.');
        return store(env, { operation: 'audit', limit, before });
      }
      if (path === '/api/admin/backup') { if (!admin) throw new ApiError(401, 'Phiên đăng nhập không hợp lệ.'); return createBackup(env); }
      if (path === '/api/admin/unit') {
        if (!admin) throw new ApiError(401, 'Phiên đăng nhập không hợp lệ.');
        const params = new URL(request.url).searchParams;
        const project = params.get('project'), code = params.get('code');
        const catalog = await hubCatalog(env);
        const useHub = catalog.projects.some(p => p.slug === project);
        if (!INVENTORY_PROJECTS.has(project) && !useHub) throw new ApiError(404, 'Dự án không tồn tại.');
        const snapshotResponse = await store(env, { operation: 'project_inventory', project, useHub }, project + '-inventory');
        if (!snapshotResponse.ok) return snapshotResponse;
        const snapshot = await snapshotResponse.json();
        const stateResponse = await store(env, { operation: 'read' });
        if (!stateResponse.ok) return stateResponse;
        const state = (await stateResponse.json()).state;
        const overrides = inventoryOverrides(state.units?.[project]);
        return json({ ok: true, revision: state.revision || 0, unit: snapshot.units[code] ? { ...snapshot.units[code], ...overrides[code] } : null, override: overrides[code] || {} });
      }
      if (path === '/api/admin/restore') {
        if (!admin) throw new ApiError(401, 'Phiên đăng nhập không hợp lệ.');
        const body = await bodyJson(request, 4 * MAX_BODY);
        let backup;
        try { backup = await decryptBackup(body.backup, env.BACKUP_KEY, env.SITE_ID || 'bando'); } catch { throw new ApiError(400, 'Không giải mã được bản sao lưu của website này.'); }
        if (!backup?.cms?.state) throw new ApiError(400, 'Thiếu dữ liệu CMS.');
        if (body.apply !== true) return json({ ok: true, preview: { createdAt: body.backup.createdAt, revision: backup.cms.state.revision || 0, projects: Object.keys(backup.cms.state.units || {}), sourceCount: Object.keys(backup.sources || {}).length }, note: 'Khôi phục CMS; nguồn Sheet được giữ nguyên và có thể cấu hình lại từ bản sao lưu.' });
        return store(env, { operation: 'restore_part', part: 'cms', value: backup.cms, expectedRevision: body.expectedRevision, user: admin.sub });
      }
      if (hubAdmin) {
        if (!admin) throw new ApiError(401, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.');
        const url = request.method === 'PUT' ? (await bodyJson(request)).url : undefined;
        return await store(env, { operation: request.method === 'PUT' ? 'save_hub_source' : 'hub_source', url }, 'inventory-hub');
      }
      if (adminInventoryProject) {
        if (!admin) throw new ApiError(401, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.');
        const operation = request.method === 'PUT' ? 'save_inventory_source' : 'inventory_source';
        const sheetUrl = request.method === 'PUT' ? (await bodyJson(request)).sheetUrl : undefined;
        return await store(env, { operation, project: adminInventoryProject, sheetUrl }, adminInventoryProject + '-inventory');
      }
      if (path === '/api/admin/save') {
        if (!configured(env)) throw new ApiError(503, 'Chưa cấu hình tài khoản quản trị trên máy chủ.');
        if (!admin) throw new ApiError(401, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.');
        const { action, payload, expectedRevision } = await bodyJson(request);
        const dynamicProjects = ['update_inventory', 'bulk_inventory', 'update_project'].includes(action) && !INVENTORY_PROJECTS.has(payload?.project)
          ? (await hubCatalog(env)).projects.map(p => p.slug) : [];
        validateMutation(action, payload, dynamicProjects);
        return await store(env, { operation: 'write', action, payload, user: admin.sub, dynamicProjects, expectedRevision });
      }
      if (path === '/api/admin/session' && !admin) throw new ApiError(401, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.');
      let state;
      if (env.CMS_STORE) {
        const response = await store(env, { operation: 'read' });
        if (!response.ok) return response;
        state = (await response.json()).state;
      } else state = await initialState(env, request);
      if (path === '/api/status') return json({ ok: true, engine: 'cloudflare-edge', version: '2.1.0', updatedAt: state.updatedAt, persistent: !!env.CMS_STORE });
      return json({ ok: true, state: path === '/api/admin/session' ? state : publicState(state) });
    } catch (error) {
      return json({ ok: false, error: error.status ? error.message : 'Máy chủ tạm thời không khả dụng.' }, error.status || 503);
    }
  }
};

export default {
  async fetch(request, env, ctx) {
    const start = Date.now(), requestId = crypto.randomUUID();
    const response = await handler.fetch(request, env, ctx);
    const headers = new Headers(response.headers);
    headers.set('X-Request-ID', requestId);
    headers.set('X-Release-ID', env.RELEASE_ID || 'development');
    headers.set('Server-Timing', 'worker;dur=' + (Date.now() - start));
    const path = new URL(request.url).pathname;
    if (path.startsWith('/api/')) console.log(JSON.stringify({ event: 'api_request', requestId, release: env.RELEASE_ID || 'development', path: path.startsWith('/api/admin/') ? '/api/admin' : path, status: response.status, durationMs: Date.now() - start }));
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
};
