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
    for (const key of ['MGC_DATA', 'PARKLAND_DATA', 'CITYON_DATA', 'MAGNOLIA_DATA']) normalizeTower(window[key]);
    for (const project of ['alluvia', 'vgg', 'vgp', 'kingpark', 'hvb', 'vhhl']) {
      const config = window[project.toUpperCase() + '_CONFIG'];
      // The legacy tile URLs return 404. Keep the packaged masterplan as the ground layer.
      if (config?.overlay) { delete config.overlay.tiles; delete config.overlay.under; }
    }
  }
  function amount(value) {
    const number = typeof value === 'number' ? value : Number(String(value || '').replace(',', '.').replace(/[^0-9.]/g, ''));
    return Number.isFinite(number) && number > 0 ? (number < 10000 ? number * 1e9 : number) : 0;
  }
  function applyOverrides(state) {
    for (const [project, key] of [['mgc', 'MGC_DATA'], ['parkland', 'PARKLAND_DATA'], ['cityon', 'CITYON_DATA'], ['magnolia', 'MAGNOLIA_DATA']]) {
      const data = normalizeTower(window[key]);
      if (!data) continue;
      const overrides = state.units?.[project] || {};
      for (const collection of Object.values(data.towerUnits)) for (const feature of collection.features || []) {
        const properties = feature.properties;
        const changes = overrides[properties.code];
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
  window.GHUB_DATA = { normalizeTower, normalizeAll, applyOverrides };
  normalizeAll();
})();
