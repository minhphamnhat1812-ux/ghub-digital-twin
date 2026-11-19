import seed from './inventory_hub_seed.json' with { type: 'json' };

const TTL = 120000;
const blocked = new Set(['__proto__', 'constructor', 'prototype']);
const statuses = new Set(['listed', 'available', 'deposit', 'locked', 'sold', 'none']);
export const validSlug = value => typeof value === 'string' && /^[a-z][a-z0-9_-]{0,63}$/.test(value) && !blocked.has(value);
const text = (value, max = 200) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const number = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
export function hubURL(value) {
  let url;
  try { url = new URL(value); } catch {}
  if (!url || url.origin !== 'https://script.google.com' || url.username || url.password || url.search || url.hash ||
      !/^\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/.test(url.pathname)) throw new Error('Hãy nhập URL Apps Script đã triển khai dạng https://script.google.com/macros/s/…/exec.');
  return url.href;
}
export function cleanProjects(data) {
  if (data?.status !== 'ok' || !Array.isArray(data.projects) || data.projects.length > 500) throw new Error('Danh mục nguồn không hợp lệ.');
  const seen = new Set();
  return data.projects.map(item => {
    if (!validSlug(item?.slug) || seen.has(item.slug) || !text(item.name)) throw new Error('Mã hoặc tên dự án nguồn không hợp lệ.');
    seen.add(item.slug);
    return { slug: item.slug, name: text(item.name), region: text(item.region), stage: text(item.stage),
      category: text(item.category), developer: text(item.developer), total_units: Math.floor(number(item.total_units) || 0),
      updated_at: text(item.updated_at, 60) };
  });
}
export function cleanInventory(data) {
  if (data?.configured !== true || !data.units || typeof data.units !== 'object' || Array.isArray(data.units) ||
      Object.keys(data.units).length > 10000 || !Number.isFinite(Date.parse(data.syncedAt))) throw new Error('Bảng hàng nguồn không hợp lệ.');
  const units = Object.create(null);
  for (const [key, row] of Object.entries(data.units)) {
    const code = text(row?.code, 100);
    if (!code || code !== key || blocked.has(code) || !/^[a-zA-Z0-9][a-zA-Z0-9_. /-]{0,99}$/.test(code) || !statuses.has(row.status) || Object.hasOwn(units, code)) throw new Error('Mã căn hoặc trạng thái nguồn không hợp lệ.');
    const price = number(row.price);
    if (row.price != null && price === null) throw new Error('Giá nguồn không hợp lệ.');
    if (price !== null && (!Number.isSafeInteger(price) || price > Number.MAX_SAFE_INTEGER)) throw new Error('Giá nguồn không hợp lệ.');
    const unit = { code, status: row.status, price: price || 0, area: number(row.area), builtArea: number(row.builtArea), kind: text(row.kind), direction: text(row.direction, 80) };
    if (row.priceBasis === 'tts') unit.priceBasis = 'tts';
    if (row.ext && typeof row.ext === 'object') {
      const ext = { tower: text(row.ext.tower, 80), floor: text(row.ext.floor, 40), view: text(row.ext.view, 300) };
      for (const field of ['priceList', 'priceTtd', 'priceTts', 'priceLoan']) {
        const amount = number(row.ext[field]);
        if (Number.isSafeInteger(amount)) ext[field] = amount;
      }
      // Only a document link is public. Notes and source-sheet metadata stay private.
      try {
        const url = new URL(row.ext.ptgLink);
        if (url.protocol === 'https:' && !url.username && !url.password && ['drive.google.com', 'docs.google.com'].includes(url.hostname)) ext.ptgLink = url.href;
      } catch {}
      unit.ext = ext;
    }
    units[code] = unit;
  }
  return { configured: true, units, syncedAt: new Date(data.syncedAt).toISOString(), sourceUpdatedAt: typeof data.sourceUpdatedAt === 'string' && Number.isFinite(Date.parse(data.sourceUpdatedAt)) ? new Date(data.sourceUpdatedAt).toISOString() : null, fetchedAt: new Date().toISOString(), lastGoodAt: new Date().toISOString(), stale: data.stale === true, located: false };
}
async function readJSON(url, fetcher) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json' } });
  if (!response.ok || Number(response.headers.get('content-length')) > 3 * 1024 * 1024) throw new Error('Không đọc được nguồn tổng.');
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Nguồn tổng trả dữ liệu trống.');
  const chunks = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 3 * 1024 * 1024) { await reader.cancel(); throw new Error('Nguồn vượt dung lượng 3 MiB.'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Private source configuration and last-good public snapshots share one Durable Object. */
export class InventoryHub {
  constructor(storage, env, fetcher = (...args) => fetch(...args), waitUntil = null) {
    this.storage = storage; this.env = env; this.fetcher = fetcher; this.requests = new Map(); this.waitUntil = waitUntil;
  }
  async source() { return await this.storage.get('hub_source') || this.env.INVENTORY_HUB_URL || null; }
  async joined(key, work) {
    if (!this.requests.has(key)) this.requests.set(key, work().finally(() => this.requests.delete(key)));
    return this.requests.get(key);
  }
  async cached(key, source, fallback, refresh) {
    if (!this.waitUntil) return refresh();
    const previous = await this.storage.get(key);
    const valid = previous?.source === source;
    if (valid && Date.now() - previous.checkedAt < TTL) return { ...previous.data, refreshing: false };
    this.waitUntil(refresh().catch(() => console.warn({ event: 'inventory_refresh_failed' })));
    return { ...(valid ? previous.data : fallback), stale: true, refreshing: true,
      lastAttemptAt: valid ? new Date(previous.checkedAt).toISOString() : null };
  }
  async projects() {
    const source = await this.source();
    if (!source) return { projects: seed.projects, automatic: false, stale: true };
    return this.cached('hub_catalog', source, { projects: seed.projects, automatic: true }, () => this.joined('catalog:' + source, async () => {
      const previous = await this.storage.get('hub_catalog');
      if (previous?.source === source && Date.now() - previous.checkedAt < TTL) return { ...previous.data, lastAttemptAt: new Date(previous.checkedAt).toISOString() };
      let data;
      try {
        const url = new URL(hubURL(source)); url.search = 'action=projects&ready=1';
        data = { projects: cleanProjects(await readJSON(url.href, this.fetcher)), automatic: true, stale: false };
      } catch { data = { projects: previous?.source === source ? previous.data.projects : seed.projects, automatic: true, stale: true }; }
      if (await this.source() !== source) return this.projects();
      await this.storage.put('hub_catalog', { source, checkedAt: Date.now(), data });
      return data;
    }));
  }
  async inventory(project) {
    if (!validSlug(project)) throw new Error('Mã dự án không hợp lệ.');
    const source = await this.source();
    const fallback = seed.inventory[project] || { configured: false, units: {}, syncedAt: null, located: false };
    if (!source) return { ...fallback, stale: true, source: 'snapshot', automatic: false };
    return this.cached('hub_units_' + project, source, { ...fallback, source: 'hub', automatic: true }, () => this.joined('units:' + source + ':' + project, async () => {
      const key = 'hub_units_' + project;
      const previous = await this.storage.get(key);
      if (previous?.source === source && Date.now() - previous.checkedAt < TTL) return previous.data;
      let data;
      try {
        const url = new URL(hubURL(source)); url.search = new URLSearchParams({ format: 'nguyentuyenbds', slug: project, include: 'ext' }).toString();
        data = { ...cleanInventory(await readJSON(url.href, this.fetcher)), source: 'hub', automatic: true };
      } catch { data = { ...(previous?.source === source ? previous.data : fallback), stale: true, source: 'hub', automatic: true }; }
      if (await this.source() !== source) return this.inventory(project);
      await this.storage.put(key, { source, checkedAt: Date.now(), data });
      return data;
    }));
  }
  async configure(value) {
    const source = hubURL(value);
    const url = new URL(source); url.search = 'action=projects&ready=1';
    const projects = cleanProjects(await readJSON(url.href, this.fetcher));
    // Validate both endpoints before activating the source.
    let sample;
    if (projects.length) {
      url.search = new URLSearchParams({ format: 'nguyentuyenbds', slug: projects[0].slug, include: 'ext' }).toString();
      sample = cleanInventory(await readJSON(url.href, this.fetcher));
    }
    await this.storage.transaction(async txn => {
      await txn.put('hub_source', source);
      await txn.put('hub_catalog', { source, checkedAt: Date.now(), data: { projects, automatic: true, stale: false } });
      if (sample) await txn.put('hub_units_' + projects[0].slug, { source, checkedAt: Date.now(), data: { ...sample, source: 'hub', automatic: true } });
    });
    return { ok: true, url: source, count: projects.length, automatic: true };
  }
}
