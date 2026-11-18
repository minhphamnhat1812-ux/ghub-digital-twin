import { readFile, writeFile } from 'node:fs/promises';
import { cleanInventory, cleanProjects } from '../inventory-hub.mjs';

// Imports only public inventory fields. The source file is never bundled or copied.
const mapping = { IOC: 'parkland', ALC: 'alluvia', ALUMI: 'alumi', SLC: 'slc', ISP: 'isp', NCLB: 'nclb', NCTH: 'ncth', STMOP: 'stmop', SVIC: 'svic', NPTTL: 'npttl', NPLB: 'nplb', ILS: 'ils', TAGHP: 'taghp', VISTA_VAN_LA: 'vistavanla', DIAMANT_BLEU: 'diamantbleu', ELEGANT_PARK: 'elegantpark', GIA22_KITA: 'gia22', EDEN_CIPUTRA: 'eden', CENTRAL_LAKESIDE: 'centrallakeside' };
const input = JSON.parse(await readFile(process.argv[2], 'utf8'));
const stamp = /(?:Z|[+-]\d\d:\d\d)$/.test(input.updated_at) ? input.updated_at : input.updated_at + '+07:00';
const projects = cleanProjects({ status: 'ok', projects: input.projects.map(p => ({ slug: mapping[p.sheet] || p.sheet.toLowerCase(), name: p.name, total_units: p.count, updated_at: stamp })) });
const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();
const status = value => {
  const v = normalize(value);
  if (/da ban/.test(v)) return 'sold';
  if (/thu hoi|chua mo ban|check admin|an \/|vcng/.test(v)) return 'none';
  if (/lock/.test(v)) return 'locked';
  if (/booking|dat coc|xac nhan coc|da vao 10|da ky ttkq/.test(v)) return 'deposit';
  if (/con hang|doc quyen/.test(v)) return 'available';
  return 'listed';
};
const inventory = {};
const conflicts = [];
for (const project of projects) {
  const raw = input.projects.find(p => (mapping[p.sheet] || p.sheet.toLowerCase()) === project.slug);
  const units = Object.create(null);
  const rows = input.units.filter(r => r['Mã dự án'] === raw.code);
  const counts = new Map();
  for (const row of rows) counts.set(String(row['Mã căn'] || '').trim(), (counts.get(String(row['Mã căn'] || '').trim()) || 0) + 1);
  const replacements = new Map();
  for (const [code, count] of counts) if (count > 1) {
    const group = rows.filter(r => String(r['Mã căn'] || '').trim() === code);
    const legal = group.map(r => String(r['Mã căn pháp lý'] || '').trim());
    if (legal.every(c => /^[A-Za-z0-9][A-Za-z0-9_. /-]{0,99}$/.test(c) && !counts.has(c)) && new Set(legal).size === group.length) group.forEach((r, i) => replacements.set(r, legal[i]));
    else conflicts.push({ project: project.slug, code, rows: count });
  }
  for (const row of rows) {
    const originalCode = String(row['Mã căn'] || '').trim();
    const code = replacements.get(row) || originalCode;
    if (!code) throw new Error('Mã căn trống: ' + project.slug);
    if (counts.get(originalCode) > 1 && !replacements.has(row)) continue;
    const n = name => typeof row[name] === 'number' && Number.isFinite(row[name]) && row[name] > 0 ? row[name] : null;
    const land = n('DT đất (m2)'), net = n('DT thông thủy (m2)'), gross = n('DT tim tường / SXD (m2)');
    const tts = n('Giá TTS (VNĐ)');
    units[code] = { code, status: status(row['Trạng thái']), price: Math.round(tts || n('Giá niêm yết (VNĐ)') || n('Giá TTTĐ / TTC (VNĐ)') || n('Giá VVNH / HTLS (VNĐ)') || 0),
      area: land || net || gross, builtArea: land ? gross : net && gross && net !== gross ? gross : null,
      kind: row['Loại hình / Số PN'], direction: row['Hướng'], ...(tts ? { priceBasis: 'tts' } : {}),
      ext: { tower: row['Phân khu / Tòa'], floor: String(row['Tầng'] || ''), view: row['View'], ptgLink: row['Link PTG'],
        priceList: n('Giá niêm yết (VNĐ)'), priceTtd: n('Giá TTTĐ / TTC (VNĐ)'), priceTts: tts, priceLoan: n('Giá VVNH / HTLS (VNĐ)') } };
  }
  inventory[project.slug] = cleanInventory({ configured: true, units, syncedAt: stamp, stale: true });
  project.total_units = Object.keys(units).length;
}
const total = Object.values(inventory).reduce((sum, p) => sum + Object.keys(p.units).length, 0);
if (total + conflicts.reduce((sum, c) => sum + c.rows, 0) !== input.total_units) throw new Error('Tổng số căn không khớp nguồn.');
await writeFile(new URL('../inventory_hub_seed.json', import.meta.url), JSON.stringify({ projects, inventory, conflicts }));
console.log(JSON.stringify({ projects: projects.length, sourceRows: input.total_units, units: total, conflicts, syncedAt: new Date(stamp).toISOString() }));
