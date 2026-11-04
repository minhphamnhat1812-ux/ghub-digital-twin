(function () {
  'use strict';
  window.MaisonLayoutView = {
    mount({ element, model, data, onFloorChange, onSelectUnit, onClose, onDetails }) {
      const $ = id => element.querySelector('#' + id);
      const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
      const number = value => Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
      const viewport = $('layoutViewport'), svg = $('floorLayoutSvg');
      let current = null, selectedCode = null, zoom = 1, fitWidth = 600, open = false, pinch = null;
      let imageRequest = 0;
      function fit() {
        if (!current || !open) return;
        fitWidth = Math.max(1, Math.min(viewport.clientWidth - 24, (viewport.clientHeight - 24) * current.width / current.height));
        size();
      }
      function size() {
        if (!current) return;
        const width = fitWidth * zoom, height = width * current.height / current.width;
        svg.style.width = width + 'px'; svg.style.height = height + 'px';
        $('layoutStage').style.width = Math.max(viewport.clientWidth, width + 24) + 'px';
        $('layoutStage').style.height = Math.max(viewport.clientHeight, height + 24) + 'px';
        $('layoutZoomLevel').textContent = Math.round(zoom * 100) + '%';
        $('layoutZoomOut').disabled = zoom <= 1; $('layoutZoomIn').disabled = zoom >= 5;
      }
      function setZoom(next) {
        const previous = zoom;
        zoom = Math.max(1, Math.min(5, next));
        const cx = (viewport.scrollLeft + viewport.clientWidth / 2) / previous;
        const cy = (viewport.scrollTop + viewport.clientHeight / 2) / previous;
        size();
        viewport.scrollLeft = cx * zoom - viewport.clientWidth / 2;
        viewport.scrollTop = cy * zoom - viewport.clientHeight / 2;
      }
      function selection(code) {
        selectedCode = code;
        element.querySelectorAll('[data-layout-code]').forEach(node => {
          const selected = node.dataset.layoutCode === code;
          node.classList.toggle('selected', selected);
          node.setAttribute('aria-pressed', String(selected));
        });
        const region = current?.regions.find(r => r.unitCode === code);
        const unit = region && model.getUnit(code);
        $('layoutSelection').hidden = !unit;
        if (unit) {
          $('layoutSelectedCode').textContent = unit.code;
          $('layoutSelectedType').textContent = unit.unitTypeLabel;
          $('layoutSelectedArea').textContent = region.part === 'single'
            ? `Thông thủy ${number(unit.areaNet)} m² · Tim tường ${number(unit.areaGross)} m²`
            : `Tầng ${region.floor} (${region.part === 'upper' ? 'tầng trên' : 'tầng dưới'}): ${number(region.levelNet)} m² thông thủy · Toàn căn ${number(unit.areaNet)} m²`;
          $('layoutSelectedPrice').textContent = model.formatPrice(unit);
        }
      }
      function pick(code) {
        if (element.dataset.imageState !== 'ready' || !current?.regions.some(r => r.unitCode === code)) return;
        selection(code);
        onSelectUnit(code, current.floor);
      }
      function show(tower, floor, code = null) {
        const next = model.getFloorLayout(tower, floor);
        const unchanged = open && current?.key === next?.key && current?.tower === tower && current?.floor === Number(floor);
        current = next; open = true;
        element.hidden = false; document.body.classList.add('layout-open');
        $('layoutTower').value = tower;
        const floors = data.units;
        const available = [...new Set(floors.filter(u => u.tower === tower).flatMap(u => u.floors))].sort((a, b) => a - b);
        $('layoutFloor').innerHTML = available.map(f => `<option value="${f}">Tầng ${String(f).padStart(2, '0')}</option>`).join('');
        $('layoutFloor').value = String(floor);
        $('layoutTitle').textContent = `Layout tòa ${tower} · Tầng ${String(floor).padStart(2, '0')}`;
        $('layoutSubtitle').textContent = current?.title || 'Ảnh được cung cấp chưa có sơ đồ của tầng này';
        $('layoutUnavailable').hidden = !!current; viewport.hidden = !current;
        $('layoutLegend').hidden = !current; $('layoutZoomControls').hidden = !current;
        if (current) {
          svg.setAttribute('viewBox', `0 0 ${current.width} ${current.height}`);
          svg.setAttribute('aria-label', `Mặt bằng phân chia căn tòa ${tower}, tầng ${floor}`);
          if (!unchanged) {
            const request = ++imageRequest;
            element.dataset.imageState = 'loading'; element.setAttribute('aria-busy', 'true');
            $('layoutImageStatus').hidden = false; $('layoutImageMessage').textContent = 'Đang tải sơ đồ tầng…'; $('layoutRetryImage').hidden = true;
            svg.innerHTML = `<image href="${current.image}" width="${current.width}" height="${current.height}"/><g class="layout-regions">${current.regions.map(r => `<polygon points="${r.points.map(p => p.join(',')).join(' ')}" data-layout-code="${esc(r.unitCode)}" data-slot="${esc(r.slot)}" role="button" tabindex="0" aria-label="${esc(r.label)}${r.part === 'upper' ? ', tầng trên duplex' : ''}" aria-pressed="false"><title>${esc(r.label)} · ${number(r.levelNet)} m²</title></polygon>`).join('')}</g>`;
            svg.querySelector('image').addEventListener('load', () => {
              if (request !== imageRequest) return;
              element.dataset.imageState = 'ready'; element.setAttribute('aria-busy', 'false'); $('layoutImageStatus').hidden = true;
            }, { once: true });
            svg.querySelector('image').addEventListener('error', () => {
              if (request !== imageRequest) return;
              element.dataset.imageState = 'error'; element.setAttribute('aria-busy', 'false');
              $('layoutImageMessage').textContent = 'Chưa tải được ảnh sơ đồ. Vui lòng thử lại.'; $('layoutRetryImage').hidden = false;
            }, { once: true });
            $('layoutLegend').innerHTML = current.regions.map(r => `<button data-layout-code="${esc(r.unitCode)}" aria-pressed="false"><strong>${esc(r.label)}</strong><small>${r.part === 'upper' ? 'Duplex · Tầng trên' : model.getUnit(r.unitCode).type} · ${number(r.levelNet)} m²</small></button>`).join('');
          }
          if (!unchanged) { zoom = 1; viewport.scrollTop = viewport.scrollLeft = 0; }
          requestAnimationFrame(fit);
        } else {
          ++imageRequest;
          element.dataset.imageState = 'unavailable'; element.setAttribute('aria-busy', 'false');
          $('layoutImageStatus').hidden = true;
        }
        selection(code);
      }
      function changeFloor() {
        const tower = $('layoutTower').value;
        let floor = Number($('layoutFloor').value);
        const units = data.units.filter(u => u.tower === tower);
        if (!units.some(u => u.floors.includes(floor))) floor = tower === 'M' ? 4 : 3;
        onFloorChange(tower, floor);
      }
      $('layoutTower').onchange = changeFloor; $('layoutFloor').onchange = changeFloor;
      $('closeLayout').onclick = onClose;
      $('layoutZoomIn').onclick = () => setZoom(zoom * 1.35);
      $('layoutZoomOut').onclick = () => setZoom(zoom / 1.35);
      $('layoutFit').onclick = () => { zoom = 1; fit(); viewport.scrollTop = viewport.scrollLeft = 0; };
      $('layoutShowDetails').onclick = () => { if (selectedCode) onDetails(selectedCode); };
      $('layoutRetryImage').onclick = () => { if (current) { const { tower, floor } = current; current = null; show(tower, floor, selectedCode); } };
      element.addEventListener('click', event => { const node = event.target.closest('[data-layout-code]'); if (node) pick(node.dataset.layoutCode); });
      svg.addEventListener('keydown', event => { if ((event.key === 'Enter' || event.key === ' ') && event.target.dataset.layoutCode) { event.preventDefault(); pick(event.target.dataset.layoutCode); } });
      element.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } });
      viewport.addEventListener('wheel', event => {
        if (event.shiftKey || !current) return;
        event.preventDefault(); setZoom(zoom * Math.exp(-event.deltaY * .0015));
      }, { passive: false });
      const distance = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
      viewport.addEventListener('touchstart', event => { if (event.touches.length === 2) { pinch = { distance: distance(event.touches), zoom }; event.preventDefault(); } }, { passive: false });
      viewport.addEventListener('touchmove', event => { if (pinch && event.touches.length === 2) { event.preventDefault(); setZoom(pinch.zoom * distance(event.touches) / pinch.distance); } }, { passive: false });
      viewport.addEventListener('touchend', () => { pinch = null; });
      new ResizeObserver(() => { if (open) fit(); }).observe(viewport);
      return {
        show, select: selection,
        hide() { open = false; element.hidden = true; document.body.classList.remove('layout-open'); },
        isOpen: () => open,
        getState: () => ({ key: current?.key, tower: current?.tower, floor: current?.floor, selectedCode, zoom })
      };
    }
  };
})();
