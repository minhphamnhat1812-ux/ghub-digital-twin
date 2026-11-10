(function () {
  'use strict';
  const data = window.MAISON_DATA, model = window.MaisonModel;
  const $ = id => document.getElementById(id);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const statusLabel = status => ({ available: 'Đang mở bán', locked: 'Đang khóa', deposited: 'Đã cọc', sold: 'Đã bán', none: 'Chưa có bảng hàng', contact: 'Liên hệ để cập nhật tình trạng' }[status] || 'Liên hệ');
  let map, layer, is2D = false, base = 'satellite', selected = null, tab = 'overview', limit = 60;
  let toastTimer, resizeTimer;
  let layoutView;

  function openLayout(tower, floor) {
    const requestedTower = tower || ($('towerFilter').value === 'all' ? selected?.tower || 'M' : $('towerFilter').value);
    const requestedFloor = floor || ($('floorFilter').value === 'all' ? selected?.floor || (requestedTower === 'M' ? 4 : 3) : Number($('floorFilter').value));
    layoutView.show(requestedTower, Number(requestedFloor), selected?.code);
    $('viewLayout').classList.add('active'); $('viewLayout').setAttribute('aria-pressed', 'true');
    $('view3d').classList.remove('active'); $('view2d').classList.remove('active');
    $('view3d').setAttribute('aria-pressed', 'false'); $('view2d').setAttribute('aria-pressed', 'false');
  }
  function closeLayout() {
    layoutView.hide();
    $('viewLayout').classList.remove('active'); $('viewLayout').setAttribute('aria-pressed', 'false');
    $('view3d').classList.toggle('active', !is2D); $('view2d').classList.toggle('active', is2D);
    $('view3d').setAttribute('aria-pressed', String(!is2D)); $('view2d').setAttribute('aria-pressed', String(is2D));
    focusProject(0);
  }

  function toast(text) {
    clearTimeout(toastTimer);
    $('toast').textContent = text;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2700);
  }
  function setExpanded(expanded) {
    $('projectPanel').classList.toggle('expanded', expanded);
    $('sheetToggle').setAttribute('aria-expanded', String(expanded));
    if (map) focusProject(300);
  }
  function setTab(next, expand = true) {
    tab = next;
    for (const name of ['overview', 'inventory', 'gallery']) $(name + 'Tab').hidden = name !== next;
    document.querySelectorAll('.panel-tabs button').forEach(button => button.classList.toggle('active', button.dataset.tab === next));
    $('sheetCaption').textContent = { overview: 'Khám phá Maison Privée', inventory: 'Danh sách & chi tiết căn hộ', gallery: 'Kiến trúc & nội thất' }[next];
    if (expand && matchMedia('(max-width: 760px)').matches) setExpanded(true);
  }
  function focusProject(duration = 650) {
    if (!map) return;
    const mobile = matchMedia('(max-width: 760px)').matches;
    const panel = $('projectPanel').getBoundingClientRect();
    const header = document.querySelector('.maison-header').getBoundingClientRect();
    const right = mobile ? innerWidth - 12 : innerWidth - 65;
    const left = mobile ? 12 : panel.right + 18;
    const bottom = mobile ? panel.top - 12 : innerHeight - 88;
    const y = (header.bottom + 25 + bottom) / 2;
    // Place the building base lower than the visible region's midpoint so the roof
    // stays visible in perspective. The model uses its supplied metre dimensions.
    const expanded = mobile && $('projectPanel').classList.contains('expanded');
    const stats = layer?.getStats();
    const lowFloor = stats?.clipped && stats.selected?.floor < 10;
    map.easeTo({ center: data.config.center, zoom: expanded ? lowFloor ? 17.5 : 16.6 : mobile ? lowFloor ? 17.7 : 17.25 : lowFloor ? 18.1 : data.config.camera.zoom,
      bearing: map.getBearing(), pitch: is2D ? 0 : data.config.camera.pitch,
      offset: [(left + right) / 2 - innerWidth / 2, y - innerHeight / 2 + (is2D ? 0 : expanded ? lowFloor ? 20 : 55 : lowFloor ? 35 : 105)], duration });
  }
  function home() {
    selected = null;
    layer?.showAll();
    $('towerFilter').value = 'all'; $('floorFilter').value = 'all'; $('typeFilter').value = 'all'; $('unitSearch').value = '';
    $('selectedUnit').hidden = true;
    $('viewCaption').textContent = 'Mô hình 3D · Hai tòa M & P';
    map.setBearing(data.config.camera.bearing);
    renderUnits();
    focusProject();
  }
  function viewMode(flat) {
    if (layoutView?.isOpen()) closeLayout();
    is2D = flat;
    $('view3d').classList.toggle('active', !flat); $('view2d').classList.toggle('active', flat);
    $('view3d').setAttribute('aria-pressed', String(!flat)); $('view2d').setAttribute('aria-pressed', String(flat));
    focusProject();
  }
  function filters() {
    return { tower: $('towerFilter').value, floor: $('floorFilter').value, query: $('unitSearch').value, type: $('typeFilter').value };
  }
  function populateFloors() {
    const current = $('floorFilter').value;
    const tower = $('towerFilter').value;
    const floors = [...new Set(data.units.filter(u => tower === 'all' || u.tower === tower).flatMap(u => u.floors))].sort((a, b) => a - b);
    $('floorFilter').innerHTML = '<option value="all">Tất cả tầng</option>' + floors.map(f => `<option value="${f}">Tầng ${String(f).padStart(2, '0')}</option>`).join('');
    $('floorFilter').value = current === 'all' || floors.includes(Number(current)) ? current : 'all';
  }
  function renderUnits() {
    const list = model.filterUnits(filters());
    $('resultCount').textContent = `${list.length.toLocaleString('vi-VN')} / ${data.units.length} căn hộ`;
    $('unitList').innerHTML = list.slice(0, limit).map(u => `<button class="unit-row${selected?.code === u.code ? ' selected' : ''}" data-code="${escape(u.code)}"><strong>${escape(u.code)}</strong><small>${escape(u.unitTypeLabel)} · Tầng ${model.floorRange(u)}</small><span class="row-area">${u.areaNet.toLocaleString('vi-VN')} m²</span></button>`).join('') || '<p class="list-note">Không tìm thấy căn phù hợp. Hãy thử mã khác hoặc bỏ bớt bộ lọc.</p>';
    $('showMore').hidden = list.length <= limit;
    $('showMore').textContent = `Xem thêm · còn ${Math.max(0, list.length - limit)} căn`;
  }
  function renderDetail(unit) {
    const catalog = data.catalog[unit.type] || {};
    $('selectedUnit').hidden = false;
    $('selectedUnit').innerHTML = `<div class="detail-heading"><strong id="detailCode">${escape(unit.code)}</strong><button id="closeDetail" aria-label="Đóng chi tiết căn">×</button></div>
      <p class="detail-type">${escape(unit.unitTypeLabel)}</p><div class="detail-metrics"><div><small>TÒA · TẦNG</small><strong>${unit.tower} · ${model.floorRange(unit)}</strong></div><div><small>LOẠI CĂN</small><strong>${escape(unit.type)}</strong></div><div><small>THÔNG THỦY</small><strong>${unit.areaNet.toLocaleString('vi-VN')} m²</strong></div><div><small>TIM TƯỜNG</small><strong>${unit.areaGross.toLocaleString('vi-VN')} m²</strong></div></div>
      <p class="detail-features">${escape(catalog.rooms || '')}</p><p class="detail-features">${escape(catalog.features || '')}</p>
      <div class="price-hero">Giá bán<strong>${escape(model.formatPrice(unit))}</strong><span class="status-contact">${escape(statusLabel(unit.status))}</span></div>
      `;
    window.ProjectInventory?.bindDetails($('selectedUnit'), unit.code, {
      price: '.price-hero strong', status: '.status-contact', amount: unit.priceFullVAT, baseStatus: unit.status
    });
    $('closeDetail').onclick = () => { selected = null; $('selectedUnit').hidden = true; layoutView?.select(null); renderUnits(); };
  }
  function selectFloor(tower, floor, { expand = true } = {}) {
    if (!['M', 'P'].includes(tower) || floor < 1 || floor > data.config.floors) return;
    selected = null;
    $('towerFilter').value = tower;
    populateFloors();
    // Some podium/refuge levels have no unit entries; the model remains selectable.
    if (!$('floorFilter').querySelector(`option[value="${Number(floor)}"]`)) $('floorFilter').add(new Option(`Tầng ${floor}`, String(floor)));
    $('floorFilter').value = String(floor);
    $('typeFilter').value = 'all'; $('unitSearch').value = '';
    $('selectedUnit').hidden = true; limit = 60;
    layer?.selectFloor(tower, Number(floor), $('cutaway').checked);
    const count = model.filterUnits({ tower, floor }).length;
    $('viewCaption').textContent = `Tòa ${tower} · Tầng ${floor} · ${count} căn`;
    setTab('inventory', expand);
    renderUnits();
    if (layoutView?.isOpen()) layoutView.show(tower, Number(floor));
    focusProject();
  }
  function selectUnit(code, options = {}) {
    const unit = model.getUnit(code);
    if (!unit) return;
    const candidate = Number(options.layoutFloor || $('floorFilter').value);
    const floor = unit.floors.includes(candidate) ? candidate : unit.floor;
    selectFloor(unit.tower, floor);
    selected = unit;
    renderUnits(); renderDetail(unit);
    if (layoutView?.isOpen()) layoutView.select(unit.code);
    $('selectedUnit').scrollIntoView({ block: 'nearest' });
  }
  function modelError(error) {
    $('loadingCard').hidden = false;
    $('loadTitle').textContent = 'Chưa tải được mô hình';
    $('loadMessage').textContent = error.message || 'Vui lòng kiểm tra kết nối và thử lại.';
    $('loadingCard').querySelector('.loading-ring').hidden = true;
    $('retryModel').hidden = false;
  }
  function addModel() {
    if (map.getLayer('maison-model')) map.removeLayer('maison-model');
    $('loadingCard').hidden = false;
    $('loadTitle').textContent = 'Đang tải sa bàn 3D';
    $('loadMessage').textContent = 'Maison Privée · Tòa M & P';
    $('loadingCard').querySelector('.loading-ring').hidden = false;
    $('retryModel').hidden = true;
    layer = model.createLayer({ onReady() { $('loadingCard').hidden = true; updateLabels(); }, onError: modelError });
    map.addLayer(layer);
  }
  function updateLabels() {
    for (const tower of ['M', 'P']) {
      const label = $('label' + tower);
      const stats = layer?.getStats();
      const level = stats?.clipped && stats.selected ? stats.selected.floor * data.config.floorHeight : data.config.floorHeight * data.config.floors;
      const [x, , z] = data.config.towers[tower].local;
      const point = layer?.project([x, level + 4, z]);
      const panel = $('projectPanel').getBoundingClientRect();
      const blocked = point && point.x >= panel.left - 25 && point.x <= panel.right + 25 && point.y >= panel.top && point.y <= panel.bottom;
      const headerBottom = document.querySelector('.maison-header').getBoundingClientRect().bottom;
      label.style.display = point && !blocked && point.x > 25 && point.x < innerWidth - 25 && point.y > headerBottom + 18 && point.y < innerHeight - 70 ? 'block' : 'none';
      if (point) { label.style.left = point.x + 'px'; label.style.top = point.y + 'px'; }
    }
  }
  function init() {
    layoutView = window.MaisonLayoutView.mount({ element: $('floorLayoutPanel'), model, data,
      onFloorChange: (tower, floor) => { selectFloor(tower, floor); openLayout(tower, floor); },
      onSelectUnit: (code, floor) => selectUnit(code, { layoutFloor: floor }),
      onClose: closeLayout,
      onDetails: code => { closeLayout(); selectUnit(code); setTab('inventory'); }
    });
    populateFloors();
    $('typeFilter').insertAdjacentHTML('beforeend', Object.entries(data.catalog).map(([key, item]) => `<option value="${escape(key)}">${escape(key)} · ${item.nfa_m2.toLocaleString('vi-VN')} m²</option>`).join(''));
    $('galleryGrid').innerHTML = data.photos.map((photo, index) => `<button class="gallery-card" data-photo="${index}"><img src="${photo.src}" alt="${escape(photo.title)}" loading="lazy" width="600" height="400"><span>${escape(photo.title)}</span><small>${escape(photo.category)}</small></button>`).join('');
    renderUnits();
    try {
      map = new maplibregl.Map({ container: 'map', antialias: true, maxPitch: 70, maxZoom: 20, minZoom: 11,
        ...data.config.camera,
        style: { version: 8, sources: { satellite: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19, attribution: 'Tiles © Esri' }, streets: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' } },
          layers: [{ id: 'maison-background', type: 'background', paint: { 'background-color': '#adc4b4' } }, { id: 'maison-satellite', type: 'raster', source: 'satellite', paint: { 'raster-saturation': -.18, 'raster-brightness-max': .9 } }, { id: 'maison-streets', type: 'raster', source: 'streets', layout: { visibility: 'none' } }] },
        attributionControl: true });
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
      map.on('load', () => { addModel(); focusProject(0); });
      map.on('render', updateLabels);
      map.on('click', event => { const hit = layer?.pick(event.point); if (hit) selectFloor(hit.tower, hit.floor); });
      map.on('mousemove', event => {
        const hit = layer?.pick(event.point);
        map.getCanvas().style.cursor = hit ? 'pointer' : '';
        $('floorHover').hidden = !hit;
        if (hit) { $('floorHover').textContent = `Tòa ${hit.tower} · Tầng ${hit.floor}`; $('floorHover').style.left = event.point.x + 'px'; $('floorHover').style.top = event.point.y + 'px'; }
      });
      map.getCanvas().addEventListener('mouseleave', () => { $('floorHover').hidden = true; });
      window.MAISON_APP = { getMap: () => map, getLayer: () => layer, selectUnit, selectFloor, home, openLayout, closeLayout, getState: () => ({ selectedCode: selected?.code, tab, is2D, filters: filters(), layout: layoutView.isOpen() ? layoutView.getState() : null }) };
    window.SHOWROOM_APP = { getMap: () => map, selectUnit, refreshAll() { renderUnits(); if (selected) { renderDetail(selected); layoutView.select(selected.code); } } };
    } catch (error) { modelError(error); }

    document.querySelectorAll('.panel-tabs button').forEach(button => { button.onclick = () => setTab(button.dataset.tab); });
    $('exploreUnits').onclick = () => setTab('inventory');
    $('sheetToggle').onclick = () => setExpanded(!$('projectPanel').classList.contains('expanded'));
    $('view3d').onclick = () => viewMode(false); $('view2d').onclick = () => viewMode(true);
    $('viewLayout').onclick = () => layoutView.isOpen() ? closeLayout() : openLayout();
    $('floorLayoutButton').onclick = () => openLayout();
    $('homeView').onclick = home;
    $('resetFloor').onclick = home;
    $('retryModel').onclick = addModel;
    $('baseToggle').onclick = () => {
      base = base === 'satellite' ? 'streets' : 'satellite';
      map.setLayoutProperty('maison-satellite', 'visibility', base === 'satellite' ? 'visible' : 'none');
      map.setLayoutProperty('maison-streets', 'visibility', base === 'streets' ? 'visible' : 'none');
      toast(base === 'satellite' ? 'Nền vệ tinh' : 'Nền bản đồ sáng');
    };
    $('fullscreen').onclick = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { toast('Trình duyệt chưa hỗ trợ toàn màn hình.'); } };
    $('towerFilter').onchange = () => { populateFloors(); selected = null; $('selectedUnit').hidden = true; limit = 60; renderUnits(); if ($('floorFilter').value !== 'all') selectFloor($('towerFilter').value === 'all' ? 'M' : $('towerFilter').value, Number($('floorFilter').value)); else layer?.showAll(); };
    $('floorFilter').onchange = () => {
      const floor = $('floorFilter').value;
      if (floor === 'all') { layer?.showAll(); selected = null; $('selectedUnit').hidden = true; renderUnits(); return; }
      const tower = $('towerFilter').value === 'all' ? (data.units.find(u => u.floor === Number(floor))?.tower || 'M') : $('towerFilter').value;
      selectFloor(tower, Number(floor));
    };
    $('typeFilter').onchange = () => { limit = 60; renderUnits(); };
    $('unitSearch').oninput = () => {
      limit = 60;
      const key = model.normalizeCode($('unitSearch').value);
      if (key) { $('towerFilter').value = 'all'; $('floorFilter').value = 'all'; $('typeFilter').value = 'all'; }
      renderUnits();
      const exact = key && model.getUnit($('unitSearch').value);
      if (exact) { const query = $('unitSearch').value; selectUnit(exact.code); $('unitSearch').value = query; renderUnits(); }
    };
    $('clearSearch').onclick = () => { $('unitSearch').value = ''; renderUnits(); $('unitSearch').focus(); };
    $('unitList').onclick = event => { const button = event.target.closest('[data-code]'); if (button) selectUnit(button.dataset.code); };
    $('showMore').onclick = () => { limit += 60; renderUnits(); };
    $('cutaway').onchange = () => layer?.setCutaway($('cutaway').checked);
    $('modelContext').onchange = () => layer?.setContext($('modelContext').checked);
    $('galleryGrid').onclick = event => {
      const button = event.target.closest('[data-photo]');
      if (!button) return;
      const photo = data.photos[Number(button.dataset.photo)];
      $('largePhoto').src = photo.src; $('largePhoto').alt = photo.title; $('photoCaption').textContent = photo.title;
      $('photoDialog').showModal();
    };
    $('closePhoto').onclick = () => $('photoDialog').close();
    $('photoDialog').onclick = event => { if (event.target === $('photoDialog')) $('photoDialog').close(); };
    window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (map) { map.resize(); focusProject(0); } }, 150); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
