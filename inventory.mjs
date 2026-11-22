/** Read-only Google Sheets inventory. Only explicitly selected sales fields leave this module. */
const plain = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').trim().toLowerCase().replace(/\s+/g, ' ');
const normalizeCode = value => String(value ?? '').trim().toUpperCase().replace(/[–—−]/g, '-').replace(/\s*-\s*/g, '-');
export const unlocatedProjects = new Set(['vinhomes', 'oceanpark']);

export function inventorySource(env, project) {
  const dedicated = env['PROJECT_INVENTORY_SHEET_' + project.toUpperCase()];
  const sources = !dedicated && env.PROJECT_INVENTORY_SHEETS ? JSON.parse(env.PROJECT_INVENTORY_SHEETS) : {};
  if (dedicated || Object.hasOwn(sources, project)) {
    const source = dedicated ? JSON.parse(dedicated) : sources[project];
    return { sheetId: String(source?.sheetId ?? ''), gid: String(source?.gid ?? '') };
  }
  if (project === 'kingpark' && env.KINGPARK_SHEETS_ID && env.KINGPARK_SHEETS_GID) {
    return { sheetId: env.KINGPARK_SHEETS_ID, gid: env.KINGPARK_SHEETS_GID };
  }
  return null;
}
function kindName(value) {
  const kinds = { dl: 'Biệt thự đơn lập', 'don lap': 'Biệt thự đơn lập', sl: 'Biệt thự song lập', 'song lap': 'Biệt thự song lập', lk: 'Nhà liền kề', 'lien ke': 'Nhà liền kề', sh: 'Shophouse' };
  return kinds[plain(value)] || String(value ?? '').trim().slice(0, 100);
}
function directionName(value) {
  const text = String(value ?? '').trim();
  const directions = { d: 'Đông', dong: 'Đông', t: 'Tây', tay: 'Tây', n: 'Nam', nam: 'Nam', b: 'Bắc', bac: 'Bắc', db: 'Đông Bắc', 'dong bac': 'Đông Bắc', dn: 'Đông Nam', 'dong nam': 'Đông Nam', tb: 'Tây Bắc', 'tay bac': 'Tây Bắc', tn: 'Tây Nam', 'tay nam': 'Tây Nam' };
  return directions[plain(text).replace(/[-.]/g, '')] || text.slice(0, 80);
}

function parseCSV(text) {
  if (text.length > 1024 * 1024) throw new Error('Bảng hàng vượt giới hạn 1 MiB.');
  const rows = []; let row = [], field = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { if (quoted && text[i + 1] === '"') { field += '"'; i++; } else quoted = !quoted; }
    else if (c === ',' && !quoted) { row.push(field); field = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (quoted) throw new Error('Bảng hàng có ô CSV chưa đóng dấu ngoặc kép.');
  row.push(field); if (row.some(value => value.trim())) rows.push(row);
  return rows;
}

function areaVI(value) {
  const text = String(value ?? '').replace(/\s*m[²2].*$/i, '').trim();
  if (!text) return null;
  const number = Number(text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text);
  return Number.isFinite(number) && number > 0 ? number : null;
}
function priceVI(value) {
  const text = String(value ?? '').trim();
  const billions = text.match(/^([\d.,]+)\s*t[yỷỉ](?:\s*vn[đd])?$/i);
  if (billions) return Math.round((areaVI(billions[1]) || 0) * 1e9) || null;
  const millions = text.match(/^([\d.,]+)\s*tr(?:i[eệ]u)?(?:\s*vn[đd])?$/i);
  if (millions) return Math.round((areaVI(millions[1]) || 0) * 1e6) || null;
  const amount = text.replace(/\s*(?:vn[đd]|[₫đ])$/i, '').replace(/\s/g, '');
  if (!/^\d+$/.test(amount) && !/^\d{1,3}([.,])\d{3}(?:\1\d{3})*$/.test(amount)) return null;
  const number = Number(amount.replace(/[.,]/g, ''));
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

export function inventoryFromCSV(text, knownCodes) {
  const rows = parseCSV(text);
  const catalog = knownCodes && new Map(knownCodes.map(code => [normalizeCode(code), code]));
  const codeAliases = ['ma can', 'ma lo', 'ma sp', 'ma bds', 'ky hieu', 'ky hieu can', 'so can', 'code', 'unit'];
  const headerIndex = rows.findIndex(row => row.some(cell => codeAliases.includes(plain(cell))));
  if (headerIndex < 0 || headerIndex > 20) throw new Error('Không tìm thấy cột Mã căn trong bảng hàng.');
  const headers = rows[headerIndex].map(plain);
  const column = (...names) => headers.findIndex(cell => names.includes(cell));
  const codeColumn = column(...codeAliases);
  const totalColumn = column('gia gom vat va kpbt', 'gia full co vat, kpbt (tam tinh)', 'gia full', 'gia niem yet', 'tong gia', 'gia ban', 'gia ban (vnd)', 'price', 'gia');
  const ttsColumn = column('tts (tam tinh) (da bao gom vat+kpbt)', 'gia tts', 'tts', 'thanh toan som');
  if (totalColumn < 0 && ttsColumn < 0) throw new Error('Không tìm thấy cột giá bán hoặc giá TTS.');
  const areaColumn = column('dtd', 'dien tich', 'dien tich dat', 'dt dat', 'area', 'dt thong thuy (m2)', 'dt thong thuy');
  const buildColumn = column('dtxd', 'dien tich xay dung', 'dt xay dung');
  const statusColumn = column('trang thai', 'status');
  const showColumn = column('hien thi', 'hien thi web', 'display');
  const directionColumn = column('huong', 'huong cua', 'huong ban cong', 'direction');
  const kindColumn = column('loai hinh', 'loai hinh can', 'loai can', 'loai sp', 'kind', 'type');
  const towerColumn = column('toa', 'phan khu', 'block', 'tower', 'zone');
  const floorColumn = column('tang', 'so tang', 'floor');
  const viewColumn = column('view', 'tam nhin');
  const ttdColumn = column('gia ttd', 'gia tien do', 'thanh toan tien do');
  const loanColumn = column('gia vay', 'vay htls', 'vay 70%');
  const ptgColumn = column('link ptg', 'phieu tinh gia', 'ptg');
  const hasExtCols = towerColumn >= 0 || floorColumn >= 0 || viewColumn >= 0 || ttdColumn >= 0 || loanColumn >= 0 || ptgColumn >= 0;
  const units = Object.create(null), seen = new Set();
  let sourceCount = 0, matchedCount = 0;
  for (let index = headerIndex + 1; index < rows.length; index++) {
    const row = rows[index], rawCode = normalizeCode(row[codeColumn]);
    if (!rawCode) continue;
    sourceCount++;
    const code = catalog ? catalog.get(rawCode) : /^[A-Z0-9][A-Z0-9._/-]{0,63}$/.test(rawCode) ? rawCode : null;
    if (!code) continue;
    matchedCount++;
    if (seen.has(code)) { delete units[code]; continue; }
    seen.add(code);
    if (showColumn >= 0 && ['khong', 'no', 'false', '0', 'an'].includes(plain(row[showColumn]))) continue;
    let status = 'listed';
    if (statusColumn >= 0 && plain(row[statusColumn])) {
      const statuses = { 'con hang': 'available', 'dang mo ban': 'available', available: 'available', 'trong quy': 'listed', listed: 'listed', 'dat coc': 'deposit', 'da coc': 'deposit', deposit: 'deposit', 'da ban': 'sold', sold: 'sold', 'tam giu': 'locked', 'dang khoa': 'locked', locked: 'locked' };
      status = statuses[plain(row[statusColumn])];
      if (!['listed', 'available', 'deposit', 'sold', 'locked'].includes(status)) continue;
    }
    const total = String(row[totalColumn] ?? '').trim();
    const tts = String(row[ttsColumn] ?? '').trim();
    const useTts = !total && !!tts;
    const priceText = useTts ? tts : total;
    const price = priceVI(priceText);
    if (priceText && !price) continue;
    const unit = {
      code, status, price, ...(useTts ? { priceBasis: 'tts' } : {}),
      area: areaVI(row[areaColumn]), builtArea: areaVI(row[buildColumn]),
      kind: kindName(row[kindColumn]), direction: directionName(row[directionColumn])
    };
    if (hasExtCols) {
      const ext = {
        tower: towerColumn >= 0 ? String(row[towerColumn] ?? '').trim().slice(0, 80) : '',
        floor: floorColumn >= 0 ? String(row[floorColumn] ?? '').trim().slice(0, 40) : '',
        view: viewColumn >= 0 ? String(row[viewColumn] ?? '').trim().slice(0, 300) : ''
      };
      const pList = totalColumn >= 0 ? priceVI(row[totalColumn]) : null;
      const pTts = ttsColumn >= 0 ? priceVI(row[ttsColumn]) : null;
      const pTtd = ttdColumn >= 0 ? priceVI(row[ttdColumn]) : null;
      const pLoan = loanColumn >= 0 ? priceVI(row[loanColumn]) : null;
      if (pList) ext.priceList = pList;
      if (pTts) ext.priceTts = pTts;
      if (pTtd) ext.priceTtd = pTtd;
      if (pLoan) ext.priceLoan = pLoan;
      if (ptgColumn >= 0 && row[ptgColumn]) {
        try {
          const url = new URL(String(row[ptgColumn]).trim());
          if (url.protocol === 'https:' && !url.username && !url.password && ['drive.google.com', 'docs.google.com'].includes(url.hostname)) ext.ptgLink = url.href;
        } catch {}
      }
      if (ext.tower || ext.floor || ext.view || ext.priceList || ext.priceTts || ext.priceTtd || ext.priceLoan || ext.ptgLink) unit.ext = ext;
    }
    units[code] = unit;
  }
  return { units, sourceCount, matchedCount };
}

export async function readGoogleInventory(config, knownCodes, fetcher = fetch) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(config.sheetId || '') || !/^\d+$/.test(config.gid || '')) throw new Error('Chưa cấu hình nguồn Google Sheets.');
  const url = `https://docs.google.com/spreadsheets/d/${config.sheetId}/export?format=csv&gid=${config.gid}`;
  const response = await fetcher(url, { signal: AbortSignal.timeout(12000), headers: { Accept: 'text/csv' } });
  if (!response.ok || !/text\/(?:csv|plain)/i.test(response.headers.get('Content-Type') || '')) throw new Error('Không đọc được Google Sheets. Hãy kiểm tra quyền xem bảng.');
  const reader = response.body.getReader(); const chunks = []; let size = 0;
  while (true) {
    const { value, done } = await reader.read(); if (done) break;
    size += value.length; if (size > 1024 * 1024) { await reader.cancel(); throw new Error('Bảng hàng vượt giới hạn 1 MiB.'); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return inventoryFromCSV(new TextDecoder().decode(bytes), knownCodes);
}

