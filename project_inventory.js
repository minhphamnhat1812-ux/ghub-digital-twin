(function () {
  'use strict';
  const labels = { listed: 'Trong quỹ', available: 'Còn hàng', deposit: 'Đặt cọc', locked: 'Tạm giữ', sold: 'Đã bán', none: 'Chưa mở bán' };
  const money = amount => amount ? Number(amount / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 3 }) + ' tỷ VNĐ' : 'Liên hệ';
  const area = amount => amount ? Number(amount).toLocaleString('vi-VN') + ' m²' : 'Chưa có';
  const normalize = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');
  const projectionLayer = 'kingpark-inventory-projection';
  const svgNS = 'http://www.w3.org/2000/svg';

  let active;
  window.ProjectInventory = { mount, money, labels, bindDetails: (...args) => active?.bindDetails(...args) };
  function mount({ project = 'kingpark', title, map, toggle, is3D, detail, focus, embedded = false }) {
    const G = window.QuyCanGeometry;
    const anchors = new Map();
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
      '<div class="kp-inventory-tools"><button type="button" data-fit>Xem toàn quỹ</button><button type="button" data-points aria-pressed="true">Điểm &amp; đường nối</button></div>' +
      '<div class="kp-inventory-list"></div><button type="button" data-more hidden>Xem thêm</button><footer><span role="status">Đang tải bảng hàng…</span><button type="button" data-refresh aria-label="Làm mới quỹ căn">↻</button></footer>';
    const layer = document.createElement('div');
    layer.className = 'kp-inventory-map';
    layer.hidden = true;
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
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

    function addProjection() {
      if (!map || project !== 'kingpark' || panel.hidden || map.getLayer(projectionLayer)) return;
      map.addLayer({
        id: projectionLayer, type: 'custom', renderingMode: '3d',
        render(gl, input) {
          matrix = input?.defaultProjectionData?.mainMatrix || input;
          schedule();
        }
      });
    }
    map?.on('style.load', addProjection);

    function open() {
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      prepare();
      refresh();
 
    }
    function prepare() {
      const pinsEnabled = !!map && project === 'kingpark';
      document.body.classList.toggle('kp-inventory-open', pinsEnabled);
      fit.hidden = points.hidden = !pinsEnabled;
      panel.querySelector('[data-project-name]').textContent = window.GHUB_DATA?.projects[project]?.title || title || project;
      if (pinsEnabled && !anchors.size) {
        for (const feature of window.KINGPARK_LOTS_3D?.features || []) {
          const position = G.anchor(feature);
          if (position) anchors.set(feature.properties.code, { position, height: Number(feature.properties.height) || 0 });
        }
      }
      addProjection();
      render();
    }
    function close() {
      panel.hidden = layer.hidden = true;
      document.body.classList.remove('kp-inventory-open');
      document.body.style.removeProperty('--kp-inventory-height');
      toggle.setAttribute('aria-expanded', 'false');
 
      clearProjection();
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
      entries = Object.values(snapshot?.units || {}).flatMap(stock => {
        const meta = project === 'kingpark' ? window.KINGPARK_LOTS_META?.[stock.code] || {} : {};
        const anchor = project === 'kingpark' ? anchors.get(stock.code) : null;
        if ((zone && zone !== meta.zone) || (status.value && stock.status !== status.value)) return [];
        const lot = { ...stock, kind: stock.kind || meta.kind, area: stock.area || meta.area };
        if (query && !normalize([lot.code, lot.kind, lot.ext?.tower, lot.ext?.floor, window.KINGPARK_ZONES?.[meta.zone]?.name].join(' ')).includes(query)) return [];
        if (embedded && ((direction.value && lot.direction !== direction.value) ||
          (minPrice.value !== '' && (!lot.price || lot.price < Number(minPrice.value) * 1e9)) ||
          (maxPrice.value !== '' && (!lot.price || lot.price > Number(maxPrice.value) * 1e9)) ||
          (minArea.value !== '' && (!lot.area || lot.area < Number(minArea.value))) ||
          (maxArea.value !== '' && (!lot.area || lot.area > Number(maxArea.value))))) return [];
        return [{ ...lot, ...anchor }];
      });
      count.textContent = entries.length.toLocaleString('vi-VN');
      sync.textContent = snapshot?.syncedAt
        ? (snapshot.source === 'snapshot' ? 'Bản dữ liệu · ' : snapshot.stale ? 'Dữ liệu gần nhất · ' : 'Google Sheets · ') + new Date(snapshot.syncedAt).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }) + (snapshot.automatic === false ? ' · Chờ kết nối tự động' : snapshot.stale ? ' · Nguồn chưa cập nhật' : '')
        : snapshot?.configured === false ? 'Chưa kết nối Google Sheets' : snapshot?.stale ? 'Chưa tải được bảng hàng' : 'Đang tải bảng hàng…';
      fit.disabled = !entries.length;
      const cards = document.createDocumentFragment();
      if (!entries.length) {
        const empty = document.createElement('p');
        empty.textContent = snapshot?.configured === false ? 'Quỹ căn sẽ xuất hiện sau khi kết nối Google Sheet của dự án này.' :
          snapshot?.syncedAt ? 'Không có căn phù hợp.' : 'Danh sách quỹ căn đang chờ dữ liệu.';
        cards.append(empty);
      }
      more.hidden = entries.length <= limit;
      entries.slice(0, limit).forEach((lot, index) => {
        const selectable = !embedded && snapshot?.located !== false && lot.located !== false && !!focus;
        const card = document.createElement(selectable ? 'button' : 'article');
        if (selectable) {
          card.type = 'button';
          card.setAttribute('aria-pressed', String(selected === lot.code));
          card.onclick = () => choose(lot);
        } else {
          card.style.cursor = 'pointer';
          card.onclick = e => {
            if (e.target.closest('button, a')) return;
            openFullUnitModal(lot);
          };
        }
        card.dataset.code = lot.code;
        const title = document.createElement('strong');
        title.textContent = (index + 1) + ' · ' + lot.code + ' · ' + labels[lot.status];
        const detail = document.createElement('span');
        detail.textContent = [lot.kind, 'DT ' + area(lot.area), lot.builtArea && 'DT xây ' + area(lot.builtArea)].filter(Boolean).join(' · ');
        const price = document.createElement('span');
        const m2Text = lot.price && lot.area ? ' (' + Math.round(lot.price / lot.area / 1e6).toLocaleString('vi-VN') + ' tr/m²)' : '';
        price.textContent = 'Hướng ' + (lot.direction || 'chưa có') + ' · ' + (lot.priceBasis === 'tts' ? 'Giá TTS ' : '') + money(lot.price) + m2Text;
        card.append(title, detail, price);
        if (lot.ext) {
          const context = document.createElement('span');
          context.textContent = [lot.ext.tower && 'Tòa ' + lot.ext.tower, lot.ext.floor && 'Tầng ' + lot.ext.floor, lot.ext.view].filter(Boolean).join(' · ');
          if (context.textContent) card.append(context);
          const extPrices = [
            lot.ext.priceTts && 'TTS: ' + money(lot.ext.priceTts),
            lot.ext.priceTtd && 'Tiến độ: ' + money(lot.ext.priceTtd),
            lot.ext.priceLoan && 'Vay: ' + money(lot.ext.priceLoan),
            lot.ext.priceList && 'Niêm yết: ' + money(lot.ext.priceList)
          ].filter(Boolean);
          if (extPrices.length) {
            const paySpan = document.createElement('span');
            paySpan.textContent = extPrices.join(' · ');
            card.append(paySpan);
          }
          if (!selectable && lot.ext.ptgLink) {
            try {
              const url = new URL(lot.ext.ptgLink);
              if (url.protocol === 'https:' && ['drive.google.com', 'docs.google.com'].includes(url.hostname)) {
                const link = document.createElement('a'); link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = '📄 Xem Phiếu tính giá / Tài liệu căn ↗';
                link.onclick = e => e.stopPropagation();
                card.append(link);
              }
            } catch {}
          }
        }
        if (!selectable) {
          const infoBtn = document.createElement('button');
          infoBtn.type = 'button';
          infoBtn.textContent = 'Chi tiết đầy đủ';
          infoBtn.onclick = e => { e.stopPropagation(); openFullUnitModal(lot); };
          card.append(infoBtn);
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
      if (stock) {
        const fullBtn = document.createElement('button');
        fullBtn.type = 'button';
        fullBtn.textContent = 'Xem chi tiết bảng hàng';
        fullBtn.onclick = () => openFullUnitModal({ code, ...stock });
        controls.append(fullBtn);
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
    function openFullUnitModal(lot) {
      const dialog = document.createElement('dialog');
      dialog.className = 'inventory-edit-dialog';
      const projTitle = window.GHUB_DATA?.projects?.[project]?.title || title || project.toUpperCase();
      const m2 = lot.price && lot.area ? Math.round(lot.price / lot.area / 1e6).toLocaleString('vi-VN') + ' triệu/m²' : 'Liên hệ';
      const rows = [
        ['Dự án', projTitle],
        ['Mã căn / Lô', lot.code],
        ['Trạng thái', labels[lot.status] || lot.status],
        ['Phân khu / Tòa', lot.ext?.tower || 'Theo mặt bằng dự án'],
        ['Tầng', lot.ext?.floor || '—'],
        ['Loại hình', lot.kind || 'Tiêu chuẩn'],
        ['DT Đất / Thông thủy', area(lot.area)],
        ['DT Xây dựng / Sàn', lot.builtArea ? area(lot.builtArea) : '—'],
        ['Hướng', lot.direction || 'Chưa cập nhật'],
        ['Tầm nhìn (View)', lot.ext?.view || '—'],
        [labelForPrice(lot), money(lot.price)],
        ['Đơn giá / m²', m2]
      ];
      if (lot.ext?.priceList) rows.push(['Giá niêm yết', money(lot.ext.priceList)]);
      if (lot.ext?.priceTts) rows.push(['Giá Thanh toán sớm (TTS)', money(lot.ext.priceTts)]);
      if (lot.ext?.priceTtd) rows.push(['Giá Thanh toán tiến độ', money(lot.ext.priceTtd)]);
      if (lot.ext?.priceLoan) rows.push(['Giá Vay NH HTLS', money(lot.ext.priceLoan)]);

      const box = document.createElement('div');
      box.style.cssText = 'display:grid;gap:10px;min-width:min(440px,84vw);';
      const h2 = document.createElement('h2');
      h2.textContent = `Chi tiết căn ${lot.code}`;
      box.appendChild(h2);

      const grid = document.createElement('div');
      grid.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px;';
      rows.forEach(([k, v]) => {
        const item = document.createElement('div');
        item.style.cssText = 'padding:8px 10px;border-radius:8px;background:rgba(15,23,42,0.05);';
        const s = document.createElement('div');
        s.style.cssText = 'font-size:11px;opacity:0.7;';
        s.textContent = k;
        const b = document.createElement('strong');
        b.textContent = v;
        item.append(s, b);
        grid.appendChild(item);
      });
      box.appendChild(grid);

      const acts = document.createElement('div');
      acts.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:6px;';
      if (lot.ext?.ptgLink) {
        try {
          const u = new URL(lot.ext.ptgLink);
          if (u.protocol === 'https:' && ['drive.google.com', 'docs.google.com'].includes(u.hostname)) {
            const a = document.createElement('a');
            a.href = u.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
            a.textContent = '📄 Mở Phiếu tính giá ↗';
            a.style.cssText = 'padding:8px 12px;border-radius:8px;background:#ff5500;color:#fff;text-decoration:none;font-weight:700;font-size:12.5px;';
            acts.appendChild(a);
          }
        } catch {}
      }
      if (!embedded && focus) {
        const fly = document.createElement('button');
        fly.type = 'button';
        fly.textContent = '🎯 Định vị trên sa bàn 3D';
        fly.onclick = () => { dialog.close(); choose(lot); };
        acts.appendChild(fly);
      }
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.textContent = 'Đóng';
      closeBtn.onclick = () => dialog.close();
      acts.appendChild(closeBtn);
      box.appendChild(acts);
      dialog.appendChild(box);
      dialog.addEventListener('close', () => dialog.remove(), { once: true });
      document.body.appendChild(dialog);
      dialog.showModal();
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
      let expectedRevision;
      const initial = { price: price.value, status: status.value };
      const save = async changes => {
        if (!Object.keys(changes).length) { dialog.close(); return; }
        for (const button of form.querySelectorAll('button')) button.disabled = true;
        message.textContent = 'Đang lưu…';
        try {
          const response = await fetch('/api/admin/save', {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (token() || '') },
            body: JSON.stringify({ expectedRevision, action: 'update_inventory', payload: { project: projectAtOpen, code, changes } })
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
      for (const control of [price, status, ...form.querySelectorAll('button:not([data-cancel])')]) control.disabled = true;
      message.textContent = 'Đang tải bản mới nhất…';
      fetch('/api/admin/unit?' + new URLSearchParams({ project: projectAtOpen, code }), { cache: 'no-store', headers: { Authorization: 'Bearer ' + (token() || '') } }).then(async response => {
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.error || 'Không đọc được căn.');
        if (!dialog.isConnected) return;
        expectedRevision = result.revision;
        const fresh = result.unit;
        if (fresh) { price.value = Number.isFinite(fresh.price) ? fresh.price : ''; status.value = Object.hasOwn(labels, fresh.status) ? fresh.status : ''; }
        initial.price = price.value; initial.status = status.value;
        for (const control of [price, status, ...form.querySelectorAll('button')]) control.disabled = false;
        message.textContent = '';
      }).catch(error => { message.textContent = error.message; });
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
      schedule();
    }
    function detailVisible() {
      return detail && (detail.classList.contains('active') || detail.style.display === 'flex');
    }
    function padding() {
      const compact = matchMedia('(max-width: 760px)').matches;
      const rect = panel.getBoundingClientRect();
      const bounds = map.getContainer().getBoundingClientRect();
      const header = document.querySelector('#navKingPark, #zoneBar')?.getBoundingClientRect().bottom || 0;
      const detailRect = selected && detailVisible() ? detail.getBoundingClientRect() : null;
      const right = !compact && selected && detailRect?.width ? Math.min(bounds.width / 3, bounds.right - detailRect.left + 16) : 36;
      return { top: Math.min(bounds.height / 3, Math.max(36, header - bounds.top + 26)), right,
        bottom: compact ? Math.min(bounds.height * .6, bounds.bottom - (detailRect?.top || rect.top) + 16) : 36,
        left: compact ? 36 : Math.min(bounds.width / 2, rect.right - bounds.left + 20) };
    }
    function choose(lot) {
      select(lot.code);
      if (focus(lot.code) === false) {
        sync.textContent = 'Sa bàn chưa sẵn sàng để mở mã này.';
        return;
      }
      if (!map || !lot.position) return;
      const p = padding();
      map.easeTo({ center: lot.position, zoom: Math.max(map.getZoom(), 19), offset: [(p.left - p.right) / 2, (p.top - p.bottom) / 2], duration: 800 });
    }
    function fitEntries(lots) {
      const positioned = lots.filter(lot => lot.position);
      if (!positioned.length) return;
      const bounds = new maplibregl.LngLatBounds();
      for (const lot of positioned) bounds.extend(lot.position);
      map.fitBounds(bounds, { padding: padding(), maxZoom: 19, duration: 900 });
    }
    function schedule() {
      if (!panel.hidden && !frame) frame = requestAnimationFrame(() => { frame = null; layout(); });
    }
    function layout() {
      const show = !panel.hidden && points.getAttribute('aria-pressed') === 'true' && matrix;
      layer.hidden = !show;
      if (!show) return;
      const rect = map.getContainer().getBoundingClientRect();
      const rail = panel.getBoundingClientRect();
      const active = hovered || selected;
      const detailRect = active === selected && detailVisible() ? detail.getBoundingClientRect() : null;
      const compact = matchMedia('(max-width: 760px)').matches;
      const groups = new Map();
      entries.forEach((lot, index) => {
        if (!lot.position) return;
        const coordinate = maplibregl.MercatorCoordinate.fromLngLat(lot.position, is3D() ? lot.height : 0);
        const point = G.project(matrix, coordinate, rect.width, rect.height);
        if (!point) return;
        point.x += rect.left;
        point.y += rect.top;
        if (point.x < rect.left || point.x > rect.right || point.y < rect.top || point.y > rect.bottom ||
            (point.x >= rail.left && point.x <= rail.right && point.y >= rail.top && point.y <= rail.bottom)) return;
        const key = map.getZoom() >= 17.4 || lot.code === active ? lot.code : Math.floor(point.x / 52) + ':' + Math.floor(point.y / 52);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ ...point, lot, index });
      });
      pins.replaceChildren();
      svg.replaceChildren();
      for (const group of groups.values()) {
        const point = group[0];
        const button = document.createElement('button');
        button.type = 'button';
        button.tabIndex = -1;
        button.style.left = point.x + 'px';
        button.style.top = point.y + 'px';
        button.textContent = group.length > 1 ? group.length + ' căn' : String(point.index + 1);
        button.setAttribute('aria-label', group.length > 1 ? 'Phóng tới cụm ' + group.length + ' căn' : 'Chọn căn ' + point.lot.code);
        button.onclick = group.length > 1 ? () => fitEntries(group.map(item => item.lot)) : () => choose(point.lot);
        pins.append(button);
        if (group.length > 1 || point.lot.code !== active) continue;
        button.classList.add('is-active');
        const card = list.children[point.index]?.getBoundingClientRect();
        const listRect = list.getBoundingClientRect();
        if (!card || card.bottom <= listRect.top || card.top >= listRect.bottom || card.right <= listRect.left || card.left >= listRect.right) continue;
        const line = document.createElementNS(svgNS, 'line');
        const start = detailRect || rail;
        const fromX = compact
          ? Math.max(start.left + 12, Math.min(start.right - 12, detailRect ? point.x : card.left + card.width / 2))
          : detailRect ? start.left : start.right;
        const fromY = compact ? start.top : detailRect ? start.top + 44 : Math.max(listRect.top, Math.min(listRect.bottom, card.top + card.height / 2));
        line.setAttribute('x1', fromX);
        line.setAttribute('y1', fromY);
        line.setAttribute('x2', point.x);
        line.setAttribute('y2', point.y);
        svg.append(line);
      }
    }
    active = { close, open, refresh, edit: openEditor, select, setProject, bindDetails, getLot,
      setZone(value) { zone = value; if (!panel.hidden) render(); }
    };
    return active;
  }
})();
