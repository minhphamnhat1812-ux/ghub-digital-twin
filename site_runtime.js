(function () {
  'use strict';
  document.getElementById('projectSelect')?.addEventListener('change', event => {
    const page = event.target.selectedOptions[0]?.dataset.page;
    if (page) {
      event.stopImmediatePropagation();
      window.location.assign(page);
    }
  }, true);
  const directory = document.querySelector('.project-directory');
  directory?.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !directory.open) return;
    event.stopPropagation();
    directory.open = false;
    directory.querySelector('summary').focus();
  });
  const inventoryProject = document.documentElement.dataset.inventoryProject;
  function adminUrl() {
    const project = window.PORTAL_APP?.getCurrentProject() || inventoryProject;
    return project ? '/admin?project=' + encodeURIComponent(project) : '/admin';
  }
  for (const link of document.querySelectorAll('a[href="/admin"], a[href="admin.html"]')) {
    link.href = adminUrl();
    if (inventoryProject === 'vinhomes') link.addEventListener('click', () => { link.href = adminUrl(); });
  }
  if (inventoryProject === 'oceanpark') {
    const link = document.createElement('a');
    link.className = 'back-link';
    link.href = adminUrl();
    link.textContent = 'Quản trị';
    document.querySelector('.header')?.appendChild(link);
  }
  if (inventoryProject && !['vinhomes', 'kingpark'].includes(inventoryProject)) {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'project-inventory-toggle';
    toggle.textContent = 'Quỹ căn';
    document.body.appendChild(toggle);
    const supportsPointers = window.ProjectInventory.supportsPointers(inventoryProject);
    function mountInventory() {
      const app = window.SHOWROOM_APP || window.MGC_APP;
      window.ProjectInventory.mount({
        project: inventoryProject,
        title: inventoryProject === 'oceanpark' ? 'Vinhomes Ocean Park' : undefined,
        toggle,
        map: supportsPointers ? app?.getMap() : undefined,
        is3D: app?.is3D,
        detail: supportsPointers ? document.querySelector('#drawerPanel, #lotDrawer') : null,
        focus(code) {
          const viewer = window.SHOWROOM_APP || window.MGC_APP;
          const select = viewer?.focusLot || viewer?.selectUnit || window.selectUnitByCode || window.searchUnitCode;
          if (!viewer?.getMap() || !select) return false;
          return select(code);
        }
      });
    }
    if (supportsPointers && document.readyState !== 'complete') {
      toggle.disabled = true;
      window.addEventListener('load', mountInventory, { once: true });
    } else mountInventory();
  }
  window.GHUB_RUNTIME = {
    adminUrl,
    disposeThree(renderer, scenes) {
      const resources = new Set();
      for (const scene of scenes || []) scene?.traverse(object => {
        if (object.geometry) resources.add(object.geometry);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (!material) continue;
          resources.add(material);
          for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
          for (const uniform of Object.values(material.uniforms || {})) if (uniform.value?.isTexture) resources.add(uniform.value);
        }
      });
      for (const resource of resources) resource.dispose();
      renderer?.dispose();
    }
  };
  const notice = document.createElement('footer');
  notice.className = 'site-price-notice';
  const priceReference = 'Giá chỉ mang tính chất tham khảo';
  notice.innerHTML = '<span>Giá chỉ mang tính chất tham khảo. · <a href="tel:0852105555">0852105555</a></span>';
  const style = document.createElement('style');
  style.textContent = '.site-price-notice{position:fixed;bottom:8px;left:50%;transform:translateX(-50%);z-index:1000;background:rgba(255,255,255,.96);color:#334155;border:1px solid #e2e8f0;border-radius:12px;padding:7px 12px;font:500 11px/1.5 Inter,Arial,sans-serif;text-align:center;box-shadow:0 2px 12px #0001;max-width:calc(100vw - 20px);width:max-content;pointer-events:auto}.site-price-notice a{font-weight:800;color:#c2410c;text-decoration:none;white-space:nowrap}.site-price-notice span{white-space:nowrap}@media(max-width:600px){.site-price-notice{font-size:10px;padding:5px 9px;bottom:max(4px,env(safe-area-inset-bottom))}.site-price-notice span{display:block}}';
  document.head.appendChild(style);
  document.body.appendChild(notice);
  const priceSelectors = '#inspectorDesc, #phtPrice, #lhtPrice, #uhtPrice, #lotPriceVal, #kpiMinPrice, .price-hero, .price-methods, .u-price, .f-unit-price';
  const referenceStyle = document.createElement('style');
  referenceStyle.textContent = '.price-reference-note{display:block;margin:4px 0 0;font:500 10px/1.4 Inter,Arial,sans-serif;letter-spacing:normal;text-transform:none;color:inherit;opacity:.85;white-space:normal;max-width:280px}.price-reference-note::before{content:"* "}';
  document.head.appendChild(referenceStyle);
  function annotatePrices(root) {
    if (!(root instanceof Element) || root.closest('.price-reference-note,.site-price-notice,.price-disclaimer')) return;
    const candidates = [...root.querySelectorAll(priceSelectors + ', th')];
    const enclosing = root.closest(priceSelectors);
    if (enclosing) candidates.unshift(enclosing);
    if (root.matches('th')) candidates.unshift(root);
    const targets = new Set();
    for (let target of candidates) {
      let parent = target.parentElement?.closest(priceSelectors);
      while (parent) { target = parent; parent = target.parentElement?.closest(priceSelectors); }
      if (!target.textContent.trim()) continue;
      if (target.matches('th, #inspectorDesc') && !/giá|\btỷ\b|VNĐ/i.test(target.textContent)) continue;
      targets.add(target);
    }
    for (const target of targets) {
      if ([...target.children].some(child => child.classList.contains('price-reference-note'))) continue;
      const note = document.createElement('small');
      note.className = 'price-reference-note';
      note.textContent = priceReference;
      target.appendChild(note);
    }
  }
  const pending = new Set();
  let scheduled = false;
  const observer = new MutationObserver(records => {
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      if (target && !target.closest('.price-reference-note,.site-price-notice')) pending.add(target);
    }
    if (!pending.size || scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      for (const root of pending) annotatePrices(root);
      pending.clear();
    });
  });
  observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  annotatePrices(document.body);
})();
