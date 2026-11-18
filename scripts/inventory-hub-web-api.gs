/** @OnlyCurrentDoc */
// Read-only public inventory API, bound to the standardized master spreadsheet.
// No endpoint exposes arbitrary tabs, Link BH rows, source IDs, contacts or notes.
const HUB_WEB_SLUGS = { IOC:'parkland',ALC:'alluvia',ALUMI:'alumi',SLC:'slc',ISP:'isp',NCLB:'nclb',NCTH:'ncth',STMOP:'stmop',SVIC:'svic',NPTTL:'npttl',NPLB:'nplb',ILS:'ils',TAGHP:'taghp',VISTA_VAN_LA:'vistavanla',DIAMANT_BLEU:'diamantbleu',ELEGANT_PARK:'elegantpark',GIA22_KITA:'gia22',EDEN_CIPUTRA:'eden',CENTRAL_LAKESIDE:'centrallakeside' };
function doGet(e) {
  const p = (e && e.parameter) || {};
  const json = value => ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const index = ss.getSheetByName('Link BH');
    if (!index) throw Error('Missing catalog');
    const projects = index.getLastRow() < 2 ? [] : index.getRange(2,1,Math.min(index.getLastRow()-1,500),19).getValues().filter(r => r[1] && r[14] && Number(r[17]) > 0).map(r => ({
      slug: HUB_WEB_SLUGS[String(r[14]).trim()] || String(r[14]).trim().toLowerCase(), name: String(r[1]), region: String(r[3] || ''), stage: String(r[4] || ''), category: String(r[5] || ''), developer: String(r[6] || ''), total_units: Number(r[17]) || 0,
      updated_at: r[18] instanceof Date ? r[18].toISOString() : String(r[18] || ''), _sheet: String(r[14]).trim()
    })).filter(r => /^[a-z][a-z0-9_-]{0,63}$/.test(r.slug) && !['__proto__','constructor','prototype'].includes(r.slug));
    if (p.action === 'projects') {
      const result = projects.map(item => {
        const sheet = ss.getSheetByName(item._sheet);
        const units = sheet ? hubWebUnits(sheet) : {};
        const out = Object.assign({}, item, { total_units: Object.keys(units).length }); delete out._sheet;
        return out;
      });
      return json({ status:'ok',projects:result });
    }
    if (p.format !== 'nguyentuyenbds' || p.sheet || p.project) throw Error('Unsupported request');
    const project = projects.find(item => item.slug === p.slug);
    if (!project) throw Error('Unknown project');
    const sheet = ss.getSheetByName(project._sheet);
    if (!sheet) throw Error('Missing sheet');
    return json({ configured:true,units:hubWebUnits(sheet),syncedAt:new Date().toISOString(),stale:false,located:false,overrides:{} });
  } catch (error) {
    return json({ status:'error',configured:false,error:'Nguồn bảng hàng chưa sẵn sàng.' });
  }
}
function hubWebUnits(sheet) {
  const rows = sheet.getRange(1,1,Math.min(sheet.getLastRow(),10001),22).getValues();
  if (rows.length < 1 || rows[0][1] !== 'Mã dự án' || rows[0][5] !== 'Mã căn' || rows[0][19] !== 'Trạng thái') throw Error('Not a standardized inventory sheet');
  const groups = new Map();
  rows.slice(1).forEach(r => {
    const code = String(r[5] || '').trim();
    if (code) { if (!groups.has(code)) groups.set(code,[]); groups.get(code).push(r); }
  });
  const units = Object.create(null);
  for (const [original, group] of groups) {
    const legal = group.map(r => String(r[6] || '').trim());
    const resolved = group.length === 1 || (new Set(legal).size === group.length && legal.every(c => /^[A-Za-z0-9][A-Za-z0-9_. /-]{0,99}$/.test(c) && !groups.has(c)));
    if (!resolved) continue; // Conflicting rows never overwrite one another silently.
    group.forEach((r,i) => {
      const code = group.length === 1 ? original : legal[i];
      if (!/^[A-Za-z0-9][A-Za-z0-9_. /-]{0,99}$/.test(code) || ['constructor','prototype','__proto__'].includes(code)) return;
      const n = i => typeof r[i] === 'number' && Number.isFinite(r[i]) && r[i] > 0 ? r[i] : null;
      const land=n(11), net=n(12), gross=n(13), tts=n(17);
      const unit = {code,status:hubWebStatus(r[19]),price:Math.round(tts||n(15)||n(16)||n(18)||0),area:land||net||gross,builtArea:land?gross:net&&gross&&net!==gross?gross:null,kind:String(r[7]||''),direction:String(r[9]||'')};
      if (tts) unit.priceBasis='tts';
      const ext = {tower:String(r[3]||''),floor:String(r[4]||''),view:String(r[10]||'')};
      for (const entry of [['priceList',15],['priceTtd',16],['priceTts',17],['priceLoan',18]]) if (n(entry[1])) ext[entry[0]]=Math.round(n(entry[1]));
      const link=String(r[20]||''); if (/^https:\/\/(?:drive|docs)\.google\.com\//.test(link)) ext.ptgLink=link;
      unit.ext=ext;units[code]=unit;
    });
  }
  return units;
}
function hubWebStatus(value) {
  const v=String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase();
  if (/da ban/.test(v)) return 'sold';
  if (/thu hoi|chua mo ban|check admin|an \/|vcng/.test(v)) return 'none';
  if (/lock/.test(v)) return 'locked';
  if (/booking|dat coc|xac nhan coc|da vao 10|da ky ttkq/.test(v)) return 'deposit';
  if (/con hang|doc quyen/.test(v)) return 'available';
  return 'listed';
}
