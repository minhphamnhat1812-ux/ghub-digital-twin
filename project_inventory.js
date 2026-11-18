(function () {
  'use strict';
  const labels = { listed: 'Trong quỹ', available: 'Còn hàng', deposit: 'Đặt cọc', locked: 'Tạm giữ', sold: 'Đã bán', none: 'Chưa mở bán' };
  const money = amount => amount ? Number(amount / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 3 }) + ' tỷ VNĐ' : 'Liên hệ';
  const area = amount => amount ? Number(amount).toLocaleString('vi-VN') + ' m²' : 'Chưa có';
  const normalize = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');
  const projectionLayer = 'lot-inventory-projection';
  const svgNS = 'http://www.w3.org/2000/svg';
  const supportsPointers = project => window.GHUB_DATA?.projects[project]?.lots === true;

  let active;
  window.ProjectInventory = { mount, money, labels, supportsPointers, bindDetails: (...args) => active?.bindDetails(...args),
    setZone: zone => active?.setZone(zone), focusLot: code => active?.focusLot(code), moveToLot: code => active?.moveToLot(code) };
  function mount({ project = 'kingpark', title, map, toggle, is3D, detail, focus, embedded = false }) {
    const G = window.QuyCanGeometry;
    const anchors = new Map();
    const mappedLots = () => map && supportsPointers(project);
    const metadata = () => window[project.toUpperCase() + '_LOTS_META'];
    let features;
    function anchorFor(code) {
      if (!mappedLots()) return;
      const parcels = window[project.toUpperCase() + '_LOTS_3D'];
      if (!parcels) return;
      features ??= new Map(parcels.features.map(feature => [feature.properties.code, feature]));
      if (!anchors.has(code)) {
        const feature = features.get(code);
        const position = feature?.geometry?.type === 'Polygon' ? G.anchor(feature) : null;
        const height = Number(feature?.properties.h ?? feature?.properties.height) || 0;
        anchors.set(code, position ? { position, height } : null);
      }
      return anchors.get(code);
    }
    let snapshot, selected, hovered, matrix, frame, request, zone = '';
    let limit = 100;
    let entries = [];
    let binding, snapshotTime = 0;
    const getLot = code => snapshot?.units?.[code] ?? snapshot?.overrides?.[code];
    const token = () => sessionStorage.getItem('ghub_cms_jwt');
    const statusAliases = { deposited: 'deposit', unavailable: 'none', booking: 'locked' };
    const labelForPrice = lot => lot?.priceBasis === 'tts' ? 'Giá TTS' : 'Giá tham khảo';
    const panel = document.createElement('aside');
    panel.className = 'kp-inventory';
    panel.id = 'projectInventory';
    panel.hidden = true;
    panel.setAttribute('aria-label', 'Quỹ căn dự án');
    panel.innerHTML = '<header><div><span data-project-name></span><h2>Quỹ căn <small></small></h2></div><button type="button" data-close aria-label="Thu gọn quỹ căn">×</button></header>' +
      '<div class="kp-inventory-filters"><input type="search" aria-label="Tìm trong quỹ căn" placeholder="Tìm mã căn, loại hình…"><select aria-label="Lọc trạng thái"><option value="">Mọi trạng thái</option></select></div>' +
      '<div class="kp-inventory-tools"><button type="button" data-fit>Xem toàn quỹ</button><button type="button" data-points aria-pressed="true">Chỉ căn</button></div>' +
      '<div class="kp-inventory-list"></div><button type="button" data-more hidden>Xem thêm</button><footer><span role="status">Đang tải bảng hàng…</span><button type="button" data-refresh aria-label="Làm mới quỹ căn">↻</button></footer>';
    const layer = document.createElement('div');
    layer.className = 'kp-inventory-map';
    layer.hidden = true;
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<defs><marker id="lot-inventory-arrow" viewBox="0 0 9 8" refX="9" refY="4" markerWidth="9" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 9 4 0 8Z" fill="#ffca7a"/></marker></defs><g></g>';
    const connectors = svg.querySelector('g');
    const pins = document.createElement('div');
    layer.append(svg, pins);
    document.body.append(panel, layer);

    const list = panel.querySelector('.kp-inventory-list');
    const search = panel.querySelector('input');
    const status = panel.querySelector('select');
    const count = panel.querySelector('small');
    const sync = panel.querySelector('[role=status]');
    const fit = panel.querySelector('[data-fit]');
    const points = panel.querySelector('[data-points]');
    const refreshButton = panel.querySelector('[data-refresh]');
    const more = panel.querySelector('[data-more]');
    const extra = document.createElement('div');
    extra.className = 'inventory-extra-filters';
    extra.innerHTML = '<label>Hướng<select aria-label="Lọc hướng"><option value="">Mọi hướng</option></select></label>' +
      '<label>Giá từ (tỷ)<input type="number" min="0" step="0.1" aria-label="Giá từ (tỷ)"></label><label>Giá đến (tỷ)<input type="number" min="0" step="0.1" aria-label="Giá đến (tỷ)"></label>' +
      '<label>Diện tích từ (m²)<input type="number" min="0" aria-label="Diện tích từ (m²)"></label><label>Diện tích đến (m²)<input type="number" min="0" aria-label="Diện tích đến (m²)"></label>';
    const [direction, minPrice, maxPrice, minArea, maxArea] = extra.querySelectorAll('select,input');
    if (embedded) {
      panel.querySelector('.kp-inventory-filters').after(extra);
      panel.querySelector('[data-close]').hidden = true;
      document.getElementById('inventoryContent').append(panel);
    }
    extra.oninput = extra.onchange = () => { limit = 100; render(); };
    more.onclick = () => { limit += 100; render(); };
    for (const [value, label] of Object.entries(labels)) status.add(new Option(label, value));
    toggle.setAttribute('aria-controls', panel.id);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.addEventListener('click', () => panel.hidden ? open() : close());
    toggle.disabled = false;
    panel.querySelector('[data-close]').onclick = () => { close(); toggle.focus(); };
    search.oninput = status.onchange = () => { limit = 100; render(); };
    fit.onclick = () => fitEntries(entries);
    points.onclick = () => { points.setAttribute('aria-pressed', String(points.getAttribute('aria-pressed') !== 'true')); schedule(); };
    refreshButton.onclick = () => refresh();
    list.addEventListener('scroll', schedule, { passive: true });
    list.addEventListener('pointerover', event => { hovered = event.target.closest('[data-code]')?.dataset.code; schedule(); });
    list.addEventListener('pointerleave', () => { hovered = null; schedule(); });
    window.addEventListener('resize', schedule);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    setInterval(refresh, 60000);
    new ResizeObserver(() => {
      if (panel.hidden) return;
      document.body.style.setProperty('--kp-inventory-height', panel.offsetHeight + 'px');
      schedule();
    }).observe(panel);
    if (detail && map) new ResizeObserver(schedule).observe(detail);

    function addProjection() {
      if (!mappedLots() || (panel.hidden && !selected) || map.getLayer(projectionLayer)) return;
      // The parcel layer is ready even when unrelated map tiles are still being requested.
      if (!map.getLayer(project + '-lots-extrusion') && !map.getLayer(project + '-lots3d-layer')) return;
      map.addLayer({
        id: projectionLayer, type: 'custom', renderingMode: '3d',
        render(gl, input) {
          matrix = input?.defaultProjectionData?.mainMatrix || input;
          schedule();
        },
        onRemove() { matrix = null; schedule(); }
      });
    }
    map?.on('idle', addProjection);
    map?.on('styledata', addProjection);

    function open() {
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      prepare();
      refresh();
 
    }
    function prepare() {
      const pinsEnabled = Boolean(mappedLots());
      document.body.classList.toggle('kp-inventory-open', pinsEnabled);
      fit.hidden = points.hidden = !pinsEnabled;
      panel.querySelector('[data-project-name]').textContent = window.GHUB_DATA?.projects[project]?.title || title || project;
      addProjection();
      render();
    }
    function close() {
      panel.hidden = layer.hidden = true;
      document.body.classList.remove('kp-inventory-open');
      document.body.style.removeProperty('--kp-inventory-height');
      toggle.setAttribute('aria-expanded', 'false');
 
      hovered = null;
      if (selected) schedule();
      else clearProjection();
    }
    function cancelRequest() {
      request?.abort();
      request = null;
      refreshButton.disabled = false;
    }
    function clearProjection() {
      if (map?.getLayer(projectionLayer)) map.removeLayer(projectionLayer);
      selected = hovered = matrix = null;
      layer.hidden = true;
    }
    function setProject(next) {
      if (project === next) return;
      cancelRequest();
      clearProjection();
      bindDetails(null);
      project = next;
      features = null;
      anchors.clear();
      for (const input of [direction, minPrice, maxPrice, minArea, maxArea]) input.value = '';
      snapshot = null;
      snapshotTime = 0;
      zone = search.value = status.value = '';
      limit = 100;
      if (!panel.hidden) {
        prepare();
        refresh();
      }
    }
    async function refresh(force = false) {
      if (request || document.hidden || (force !== true && panel.hidden && !binding?.host.getClientRects().length)) return;
      const controller = request = new AbortController();
      refreshButton.disabled = true;
      try {
        const response = await fetch('/api/inventory/' + encodeURIComponent(project), { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error();
        const updated = await response.json();
        if (request !== controller) return;
        snapshot = updated;
        const chosenDirection = direction.value;
        direction.replaceChildren(new Option('Mọi hướng', ''));
        [...new Set(Object.values(updated.units || {}).map(u => u.direction).filter(Boolean))].sort().forEach(value => direction.add(new Option(value, value)));
        direction.value = chosenDirection;
        snapshotTime = Date.now();
        renderDetails();
        return true;
      } catch {
        if (request === controller) snapshot = { ...snapshot, stale: true };
        return false;
      } finally {
        if (request === controller) {
          request = null;
          refreshButton.disabled = false;
          if (!panel.hidden) render();
        }
      }
    }
    function render() {
      const query = normalize(search.value);
      const scroll = [list.scrollLeft, list.scrollTop];
      const stockEntries = Object.values(snapshot?.units || {});
      const lots = mappedLots() ? metadata() : null;
      const fromMap = lots && !stockEntries.length;
      const candidates = fromMap ? Object.keys(lots).map(code => ({ code })) : stockEntries;
      entries = candidates.flatMap(stock => {
        const meta = lots?.[stock.code] || {};
        if ((zone && zone !== meta.zone) || (status.value && stock.status !== status.value)) return [];
        const lot = { ...stock, kind: stock.kind || meta.kind, area: stock.area || meta.area };
        if (query && !normalize([lot.code, lot.kind, lot.ext?.tower, lot.ext?.floor, meta.zoneName || window[project.toUpperCase() + '_ZONES']?.[meta.zone]?.name].join(' ')).includes(query)) return [];
        if (embedded && ((direction.value && lot.direction !== direction.value) ||
          (minPrice.value !== '' && (!lot.price || lot.price < Number(minPrice.value) * 1e9)) ||
          (maxPrice.value !== '' && (!lot.price || lot.price > Number(maxPrice.value) * 1e9)) ||
          (minArea.value !== '' && (!lot.area || lot.area < Number(minArea.value))) ||
          (maxArea.value !== '' && (!lot.area || lot.area > Number(maxArea.value))))) return [];
        return [lot];
      });
      count.textContent = entries.length.toLocaleString('vi-VN');
      sync.textContent = snapshot?.syncedAt
        ? (snapshot.source === 'snapshot' ? 'Bản dữ liệu · ' : snapshot.stale ? 'Dữ liệu gần nhất · ' : 'Google Sheets · ') + new Date(snapshot.syncedAt).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }) + (snapshot.automatic === false ? ' · Chờ kết nối tự động' : snapshot.stale ? ' · Nguồn chưa cập nhật' : '')
        : snapshot?.configured === false ? 'Chưa kết nối Google Sheets' : snapshot?.stale ? 'Chưa tải được bảng hàng' : 'Đang tải bảng hàng…';
      if (fromMap) sync.textContent = 'Mã lô trên sa bàn · Chưa có dữ liệu bảng hàng';
      fit.disabled = !entries.length;
      const cards = document.createDocumentFragment();
      if (!entries.length) {
        const empty = document.createElement('p');
        empty.textContent = fromMap ? 'Không tìm thấy mã lô phù hợp.' : snapshot?.configured === false ? 'Quỹ căn sẽ xuất hiện sau khi kết nối Google Sheet của dự án này.' :
          snapshot?.syncedAt ? 'Không có căn phù hợp.' : 'Danh sách quỹ căn đang chờ dữ liệu.';
        cards.append(empty);
      }
      more.hidden = entries.length <= limit;
      entries.slice(0, limit).forEach((lot, index) => {
        const selectable = !embedded && !!focus && (lots ? Boolean(anchorFor(lot.code)) : snapshot?.located !== false && lot.located !== false);
        const card = document.createElement(selectable ? 'button' : 'article');
        if (selectable) {
          card.type = 'button';
          card.setAttribute('aria-pressed', String(selected === lot.code));
          card.onclick = () => choose(lot);
        }
        card.dataset.code = lot.code;
        const title = document.createElement('strong');
        title.textContent = [index + 1, lot.code, labels[lot.status]].filter(Boolean).join(' · ');
        const detail = document.createElement('span');
        detail.textContent = [lot.kind, 'DT ' + area(lot.area), lot.builtArea && 'DT xây ' + area(lot.builtArea)].filter(Boolean).join(' · ');
        const price = document.createElement('span');
        price.textContent = 'Hướng ' + (lot.direction || 'chưa có') + ' · ' + (lot.priceBasis === 'tts' ? 'Giá TTS ' : '') + money(lot.price);
        card.append(title, detail);
        if (!fromMap) card.append(price);
        if (lot.ext) {
          const context = document.createElement('span');
          context.textContent = [lot.ext.tower && 'Tòa ' + lot.ext.tower, lot.ext.floor && 'Tầng ' + lot.ext.floor, lot.ext.view].filter(Boolean).join(' · ');
          card.append(context);
          if (embedded && lot.ext.ptgLink) {
            try {
              const url = new URL(lot.ext.ptgLink);
              if (url.protocol === 'https:' && ['drive.google.com', 'docs.google.com'].includes(url.hostname)) {
                const link = document.createElement('a'); link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'Xem tài liệu căn ↗'; card.append(link);
              }
            } catch {}
          }
        }
        if (!selectable && token()) {
          const edit = document.createElement('button');
          edit.type = 'button';
          edit.textContent = 'Sửa giá và trạng thái';
          edit.onclick = () => openEditor(lot.code, lot);
          card.append(edit);
        }
        cards.append(card);
      });
      const focused = list.contains(document.activeElement) ? document.activeElement.dataset.code : null;
      list.replaceChildren(cards);
      list.scrollTo(...scroll);
      if (focused) [...list.children].find(card => card.dataset.code === focused)?.focus({ preventScroll: true });
      if (snapshot?.located === false && snapshot.syncedAt) sync.textContent += ' · Chưa có vị trí theo mã';
      schedule();
    }
    function bindDetails(host, code, fields = {}) {
      binding?.controls.remove();
      binding = null;
      if (mappedLots()) select(code || null);
      if (!host || !code) return;
      const node = key => host.querySelector(fields[key] || '[data-missing]');
      const price = node('price'), label = node('label'), group = node('group');
      const statuses = Array.from(host.querySelectorAll(fields.status || '[data-missing]'), element => {
        delete element.dataset.inventoryStatus;
        return { element, text: element.textContent };
      });
      const controls = document.createElement('div');
      controls.className = 'inventory-detail-controls';
      if (group) group.before(controls);
      else host.append(controls);
      binding = { host, code, fields, price, statuses, label, group, controls,
        original: { price: price?.firstChild?.textContent ?? '', label: label?.textContent ?? '' } };
      renderDetails();
      if (!snapshot || Date.now() - snapshotTime >= 60000) refresh(true);
    }
    function renderDetails() {
      if (!binding?.host.isConnected) return;
      const { code, fields, price, statuses, label, group, controls, original } = binding;
      const stock = getLot(code);
      const hasPrice = stock && Object.hasOwn(stock, 'price');
      const hasStatus = stock && Object.hasOwn(labels, stock.status);
      const signature = JSON.stringify([stock, !!token()]);
      if (binding.signature === signature) return;
      binding.signature = signature;
      if (price && (hasPrice || binding.hadPrice)) price.textContent = hasPrice ? money(stock.price) : original.price;
      binding.hadPrice = !!hasPrice;
      if (label) label.textContent = hasPrice ? labelForPrice(stock) : original.label;
      for (const { element, text } of statuses) {
        element.textContent = hasStatus ? labels[stock.status] : text;
        if (hasStatus) element.dataset.inventoryStatus = stock.status;
        else delete element.dataset.inventoryStatus;
      }
      if (group) group.classList.toggle('inventory-replaced-price', !!hasPrice);
      controls.replaceChildren();
      if ((hasPrice && !price) || (hasStatus && !statuses.length)) {
        const sales = document.createElement('p');
        sales.className = 'inventory-detail-sales';
        sales.textContent = [hasPrice && !price && labelForPrice(stock) + ' · ' + money(stock.price),
          hasStatus && !statuses.length && labels[stock.status]].filter(Boolean).join(' · ');
        controls.append(sales);
      }
      if (token()) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Sửa giá và trạng thái';
        button.onclick = () => openEditor(code, {
          price: hasPrice ? stock.price : fields.amount,
          status: hasStatus ? stock.status : statusAliases[fields.baseStatus] || fields.baseStatus
        });
        controls.append(button);
      }
    }
    function openEditor(code, values) {
      const projectAtOpen = project;
      const dialog = document.createElement('dialog');
      dialog.className = 'inventory-edit-dialog';
      dialog.innerHTML = '<form><h2></h2><p>Bản chỉnh sửa trên web được ưu tiên so với bảng hàng.</p>' +
        '<label>Giá (VNĐ)<input name="price" type="number" min="0" step="1" max="9007199254740991" placeholder="Theo bảng hàng"></label>' +
        '<label>Trạng thái<select name="status"><option value="">Theo bảng hàng</option></select></label>' +
        '<p role="status"></p><div><button type="submit">Lưu thay đổi</button><button type="button" data-reset>Về dữ liệu đồng bộ</button><button type="button" data-cancel>Đóng</button></div></form>';
      const form = dialog.querySelector('form');
      const price = form.elements.price;
      const status = form.elements.status;
      const message = dialog.querySelector('[role=status]');
      dialog.querySelector('h2').textContent = 'Sửa căn ' + code;
      price.value = Number.isFinite(values.price) ? Math.round(values.price) : '';
      for (const [value, label] of Object.entries(labels)) status.add(new Option(label, value));
      status.value = Object.hasOwn(labels, values.status) ? values.status : '';
      const initial = { price: price.value, status: status.value };
      const save = async changes => {
        if (!Object.keys(changes).length) { dialog.close(); return; }
        for (const button of form.querySelectorAll('button')) button.disabled = true;
        message.textContent = 'Đang lưu…';
        try {
          const response = await fetch('/api/admin/save', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (token() || '') },
            body: JSON.stringify({ action: 'update_inventory', payload: { project: projectAtOpen, code, changes } })
          });
          const result = await response.json();
          if (!response.ok || !result.ok) throw new Error(result.error || 'Chưa lưu được thay đổi.');
          if (project === projectAtOpen) {
            cancelRequest();
            if (!await refresh(true)) {
              message.textContent = 'Đã lưu trên máy chủ. Mở lại Quỹ căn để tải dữ liệu mới.';
              return;
            }
          }
          dialog.close();
        } catch (error) {
          message.textContent = error.message;
        } finally {
          for (const button of form.querySelectorAll('button')) button.disabled = false;
        }
      };
      form.onsubmit = event => {
        event.preventDefault();
        const changes = {};
        if (price.value !== initial.price) changes.inventoryPrice = price.value === '' ? null : price.valueAsNumber;
        if (status.value !== initial.status) changes.inventoryStatus = status.value || null;
        save(changes);
      };
      dialog.querySelector('[data-reset]').onclick = () => save({ inventoryPrice: null, inventoryStatus: null });
      dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
      dialog.addEventListener('close', () => dialog.remove(), { once: true });
      document.body.append(dialog);
      dialog.showModal();
      return dialog;
    }
    function select(code) {
      selected = code;
      hovered = null;
      for (const card of list.children) {
        if (card.dataset.code) card.setAttribute('aria-pressed', String(card.dataset.code === code));
      }
      const card = [...list.children].find(item => item.dataset.code === code);
      card?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (selected) addProjection();
      else if (panel.hidden) clearProjection();
      schedule();
    }
    function detailVisible() {
      return detail && (detail.classList.contains('active') || detail.style.display === 'flex');
    }
    function padding() {
      const compact = matchMedia('(max-width: 760px)').matches;
      const rect = panel.getBoundingClientRect();
      const bounds = map.getContainer().getBoundingClientRect();
      const chrome = document.querySelectorAll('#navKingPark, #navVhhl, #navHvb, #zoneBar, .zone-bar, .app-header, .search-box');
      const header = Math.max(0, ...Array.from(chrome, element => element.getBoundingClientRect().bottom));
      const detailRect = selected && detailVisible() ? detail.getBoundingClientRect() : null;
      const right = !compact && selected && detailRect?.width ? Math.min(bounds.width / 3, bounds.right - detailRect.left + 16) : 36;
      return { top: Math.min(bounds.height / 3, Math.max(36, header - bounds.top + 26)), right,
        bottom: compact && (detailRect || !panel.hidden) ? Math.min(bounds.height * .67, bounds.bottom - (detailRect?.top ?? rect.top) + 14) : 36,
        left: compact || panel.hidden ? 36 : Math.min(bounds.width / 2, rect.right - bounds.left + 20) };
    }
    function choose(lot) {
      if (focus(lot.code) === false) {
        sync.textContent = 'Sa bàn chưa sẵn sàng để mở mã này.';
        return false;
      }
      select(lot.code);
      moveToLot(lot.code);
      return true;
    }
    function moveToLot(code) {
      const anchor = anchorFor(code);
      if (!anchor) return false;
      const p = padding();
      const compact = matchMedia('(max-width: 760px)').matches;
      const tilted = is3D();
      // On a phone the roof projects above the ground center. Leave room under the search controls.
      const roofOffset = compact && tilted ? Math.min(40, Math.max(0, map.getCanvas().clientHeight - p.top - p.bottom) / 4) : 0;
      const pitch = tilted ? (compact ? 24 : Math.max(24, Math.min(map.getPitch(), 42))) : 0;
      map.easeTo({ center: anchor.position, zoom: compact ? 19.2 : Math.max(map.getZoom(), 19.2), pitch,
        offset: [(p.left - p.right) / 2, (p.top - p.bottom) / 2 + roofOffset], duration: 800 });
      return true;
    }
    function fitEntries(lots) {
      const positioned = lots.map(lot => anchorFor(lot.code)).filter(Boolean);
      if (!positioned.length) return;
      const bounds = new maplibregl.LngLatBounds();
      for (const lot of positioned) bounds.extend(lot.position);
      map.fitBounds(bounds, { padding: padding(), maxZoom: 19, duration: 900 });
    }
    function schedule() {
      if ((!panel.hidden || selected || !layer.hidden) && !frame) frame = requestAnimationFrame(() => { frame = null; layout(); });
    }
    function layout() {
      const showPins = !panel.hidden && points.getAttribute('aria-pressed') === 'true';
      const active = showPins ? hovered || selected : selected;
      const show = matrix && mappedLots() && (showPins || (active && panel.hidden));
      layer.hidden = !show;
      if (!show) return;
      const rect = map.getContainer().getBoundingClientRect();
      const rail = panel.getBoundingClientRect();
      const detailRect = detailVisible() ? detail.getBoundingClientRect() : null;
      const compact = matchMedia('(max-width: 760px)').matches;
      const listRect = list.getBoundingClientRect();
      const canvas = map.getCanvas();
      const tilt = is3D();
      const closeZoom = map.getZoom() >= 17.4;
      const displayed = showPins ? entries.slice(0, limit) : [];
      if (active && !displayed.some(lot => lot.code === active)) displayed.push({ code: active });
      const groups = new Map();
      displayed.forEach((lot, index) => {
        const anchor = anchorFor(lot.code);
        if (!anchor) return;
        const coordinate = maplibregl.MercatorCoordinate.fromLngLat(anchor.position, tilt ? anchor.height : 0);
        const point = G.project(matrix, coordinate, canvas.clientWidth, canvas.clientHeight);
        if (!point) return;
        point.x += rect.left;
        point.y += rect.top;
        if (point.x < rect.left || point.x > rect.right || point.y < rect.top || point.y > rect.bottom ||
            [rail, detailRect].some(box => box && point.x >= box.left && point.x <= box.right && point.y >= box.top && point.y <= box.bottom)) return;
        const key = closeZoom || lot.code === active ? lot.code : Math.floor(point.x / 52) + ':' + Math.floor(point.y / 52);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ ...point, lot, index });
      });
      pins.replaceChildren();
      connectors.replaceChildren();
      for (const group of groups.values()) {
        const point = group[0];
        const button = document.createElement('button');
        button.type = 'button';
        button.tabIndex = -1;
        button.style.left = point.x + 'px';
        button.style.top = point.y + 'px';
        button.textContent = group.length > 1 ? group.length + ' căn' : point.lot.code === active ? point.lot.code : String(point.index + 1);
        button.setAttribute('aria-label', group.length > 1 ? 'Phóng tới cụm ' + group.length + ' căn' : 'Chọn căn ' + point.lot.code);
        button.onclick = group.length > 1 ? () => fitEntries(group.map(item => item.lot)) : () => choose(point.lot);
        pins.append(button);
        if (group.length > 1 || (active && point.lot.code !== active)) continue;
        button.classList.toggle('is-active', point.lot.code === active);
        const card = list.children[point.index]?.getBoundingClientRect();
        const fromDetail = active === selected && detailRect;
        if (!fromDetail && (!card || card.bottom <= listRect.top || card.top >= listRect.bottom || card.right <= listRect.left || card.left >= listRect.right)) continue;
        const line = document.createElementNS(svgNS, 'line');
        const start = fromDetail || rail;
        const fromX = compact
          ? Math.max(start.left + 12, Math.min(start.right - 12, fromDetail ? point.x : card.left + card.width / 2))
          : fromDetail ? start.left : start.right;
        const fromY = compact ? start.top : fromDetail ? Math.min(start.bottom, start.top + 44) : Math.max(listRect.top, Math.min(listRect.bottom, card.top + card.height / 2));
        line.setAttribute('x1', fromX);
        line.setAttribute('y1', fromY);
        line.setAttribute('x2', point.x);
        line.setAttribute('y2', point.y);
        line.setAttribute('marker-end', 'url(#lot-inventory-arrow)');
        line.dataset.code = point.lot.code;
        connectors.append(line);
      }
    }
    active = { close, open, refresh, edit: openEditor, select, setProject, bindDetails, getLot, moveToLot,
      focusLot(code) { return Boolean(anchorFor(code)) && choose({ code }); },
      setZone(value) { zone = value; if (!panel.hidden) render(); }
    };
    return active;
  }
})();
