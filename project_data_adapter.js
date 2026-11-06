/** Normalize exported map data to the shared portal/showroom interface. */
(function () {
  'use strict';
  const empty = () => ({ type: 'FeatureCollection', features: [] });
  function normalizeTower(data) {
    if (!data) return;
    const config = data.config || {};
    const geo = data.geojsons || {};
    data.towerUnits = geo.unitsByTower || data.towerUnits || {};
    data.towerFloors = geo.floorsByTower || data.towerFloors || {};
    data.allFloorsGeo = geo.floors || data.allFloorsGeo || empty();
    data.contextGeo = geo.others || geo.blocks || data.contextGeo || empty();
    data.trafficGeo = geo.roads || data.trafficGeo || empty();
    data.towerStats = config.towerStats || data.towerStats || {};
    data.textures = config.textures || data.textures || {};
    data.groundDataUrl = config.ground?.url || data.groundDataUrl;
    data.groundCoords = config.ground?.coordinates || data.groundCoords;
    if (config.groundTiles?.[0]) data.textures.ground ||= config.groundTiles[0].url;
    return data;
  }
  function normalizeAll() {
    for (const key of ['MGC_DATA', 'PARKLAND_DATA', 'CITYON_DATA', 'MAGNOLIA_DATA', 'MAISON_DATA']) normalizeTower(window[key]);
    for (const project of ['alluvia', 'vgg', 'vgp', 'kingpark', 'hvb', 'vhhl']) {
      const config = window[project.toUpperCase() + '_CONFIG'];
      const meta = window[project.toUpperCase() + '_LOTS_META'];
      for (const feature of window[project.toUpperCase() + '_LOTS_3D']?.features || []) {
        const properties = feature.properties;
        if (!properties) continue;
        properties.h ??= properties.height;
        properties.color ??= properties.fill;
        const lot = meta?.[properties.code];
        if (lot) {
          lot.height ??= properties.h;
          lot.color ??= lot.fill || properties.color;
        }
      }
      // The legacy tile URLs return 404. Keep the packaged masterplan as the ground layer.
      if (config?.overlay) { delete config.overlay.tiles; delete config.overlay.under; }
    }
  }
  function amount(value) {
    const number = typeof value === 'number' ? value : Number(String(value || '').replace(',', '.').replace(/[^0-9.]/g, ''));
    return Number.isFinite(number) && number > 0 ? (number < 10000 ? number * 1e9 : number) : 0;
  }
  function applyOverrides(state) {
    for (const [project, key] of [['mgc', 'MGC_DATA'], ['parkland', 'PARKLAND_DATA'], ['cityon', 'CITYON_DATA'], ['magnolia', 'MAGNOLIA_DATA'], ['maison', 'MAISON_DATA']]) {
      const data = normalizeTower(window[key]);
      if (!data) continue;
      const overrides = state.units?.[project] || {};
      for (const collection of Object.values(data.towerUnits)) for (const feature of collection.features || []) {
        const properties = feature.properties;
        const changes = overrides[properties.code] || (project === 'maison' ? properties.aliases?.map(code => overrides[code]).find(Boolean) : undefined);
        if (!changes) continue;
        for (const key of ['status', 'cmsNote', 'unitType', 'unitTypeLabel', 'direction', 'views']) if (changes[key] !== undefined) properties[key] = changes[key];
        if (changes.status) { properties.av = changes.status === 'available' ? 1 : 0; properties.inStock = changes.status === 'none' ? 0 : 1; }
        const price = changes.price_tts ?? (changes.price !== undefined ? amount(changes.price) : undefined);
        if (price !== undefined) {
          properties.priceFullVAT = Number(price);
          let prices = {};
          try { prices = typeof properties.prices === 'string' ? JSON.parse(properties.prices) : properties.prices || {}; } catch {}
          prices.price_tts = Number(price);
          properties.prices = JSON.stringify(prices);
        }
      }
    }
    for (const [project, stock] of [['hsg', window.HSG_STOCK], ['lep', window.LEP_DATA?.stock]]) {
      for (const tower of stock?.projects?.[0]?.towers || []) for (const unit of tower.units || []) {
        const changes = state.units?.[project]?.[unit.code];
        if (!changes) continue;
        if (changes.status) unit.cmsStatus = changes.status;
        if (changes.price !== undefined) { unit.listedPrice = amount(changes.price); unit.priceFullVAT = unit.listedPrice; }
      }
    }
    for (const project of ['alluvia', 'vgg', 'vgp', 'kingpark', 'hvb', 'vhhl']) {
      const meta = window[project.toUpperCase() + '_LOTS_META'];
      for (const [code, changes] of Object.entries(state.units?.[project] || {})) {
        if (!meta?.[code]) continue;
        for (const key of ['status', 'cmsNote', 'kind']) if (changes[key] !== undefined) meta[code][key] = changes[key];
        if (changes.price !== undefined) meta[code].price = amount(changes.price) / 1e9;
        if (changes.area !== undefined && Number(changes.area) > 0) meta[code].area = Number(changes.area);
      }
    }
  }
  const projects = {
    oceanpark: { title: 'Vinhomes Ocean Park', url: 'vinhomes_ocean_park.html', standalone: true },
    vinhomes: { title: 'Vinhomes Olympic', url: 'index.html' },
    hsg: { title: 'Hanoi Seasons Garden' },
    lep: { title: 'LUMIÈRE Essence Peak' },
    mgc: { title: 'Masteri Grand Coast', url: 'masteri_grand_coast.html' },
    parkland: { title: 'The Parkland', url: 'the_parkland.html' },
    cityon: { title: 'The CityOn', url: 'the_cityon.html' },
    alluvia: { title: 'Alluvia City', url: 'alluvia_city.html', lots: true },
    vgg: { title: 'Vinhomes Global Gate Cổ Loa', url: 'vinhomes_global_gate.html', lots: true },
    vgp: { title: 'Vinhomes Green Paradise', url: 'vinhomes_green_paradise.html', lots: true },
    magnolia: { title: 'The Magnolia', url: 'the_magnolia.html' },
    maison: { title: 'Maison Privée', url: 'maison_privee.html' },
    kingpark: { title: 'Vinhomes King Park', url: 'vinhomes_king_park.html', lots: true },
    hvb: { title: 'Vinhomes Hải Vân Bay', url: 'vinhomes_hai_van_bay.html', lots: true },
    vhhl: { title: 'Vinhomes Global Gate Hạ Long', url: 'vinhomes_global_gate_ha_long.html', lots: true }
  };
  const inventoryCache = new Map();
  const normalizeCode = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');
  function getInventory(project) {
    const prefix = project.toUpperCase();
    const meta = window[prefix + '_LOTS_META'];
    const stock = project === 'hsg' ? window.HSG_STOCK : project === 'lep' ? window.LEP_DATA?.stock : null;
    const towers = window[prefix + '_DATA']?.towerUnits;
    const source = meta || stock || towers;
    if (!source) return [];
    if (inventoryCache.get(project)?.source === source) return inventoryCache.get(project).entries;
    let entries;
    if (meta) {
      const geometry = new Map((window[prefix + '_LOTS_3D']?.features || []).map(f => [String(f.properties?.code || f.id), f.geometry]));
      entries = Object.values(meta).map(properties => ({ properties, geometry: geometry.get(properties.code) }));
    } else if (stock) {
      entries = (stock.projects || []).flatMap(p => p.towers || []).flatMap(t => (t.units || []).map(properties => ({ properties })));
    } else {
      entries = Object.values(towers).flatMap(c => c.features || []).map(f => ({ properties: f.properties, geometry: f.geometry }));
    }
    entries = entries.filter(e => e.properties?.code).map(e => ({ ...e, project, code: String(e.properties.code), key: normalizeCode(e.properties.code) }));
    inventoryCache.set(project, { source, entries });
    return entries;
  }
  function searchInventory(query, currentProject, limit = 8) {
    const key = normalizeCode(query);
    if (!key) return [];
    const found = [];
    const order = [currentProject, ...Object.keys(projects).filter(p => p !== currentProject)];
    for (const project of order) {
      for (const entry of getInventory(project)) {
        if (entry.key.includes(key)) found.push({ ...entry, rank: entry.key === key ? 0 : entry.key.startsWith(key) ? 1 : 2 });
      }
    }
    return found.sort((a, b) => a.rank - b.rank || Number(b.project === currentProject) - Number(a.project === currentProject)).slice(0, limit);
  }
  window.GHUB_DATA = { normalizeTower, normalizeAll, applyOverrides, projects, getInventory, searchInventory, normalizeCode };
  normalizeAll();
})();
