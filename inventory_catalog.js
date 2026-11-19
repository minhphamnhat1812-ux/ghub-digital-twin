(function () {
  'use strict';
  let pending, loadedAt = 0;
  window.InventoryCatalog = { invalidate() { pending = null; }, load() {
    if (Date.now() - loadedAt > 120000) pending = null;
    if (!pending) pending = fetch('/api/projects', { signal: AbortSignal.timeout(15000) }).then(async response => {
      const data = await response.json();
      if (!response.ok || !data.ok || !Array.isArray(data.projects)) throw new Error('Chưa tải được danh mục dự án.');
      loadedAt = Date.now(); return data;
    }).catch(error => { pending = null; throw error; });
    return pending;
  } };
  if (document.body.classList.contains('inventory-page')) return;
  const select = document.getElementById('projectSelect');
  if (!select) return;
  window.InventoryCatalog.load().then(data => {
    const existing = new Set([...select.options].map(o => o.value));
    const group = document.createElement('optgroup'); group.label = 'Bảng hàng các dự án';
    for (const item of data.projects) {
      if (existing.has(item.slug)) continue;
      const option = new Option(item.title || item.name, item.slug); option.dataset.page = item.inventoryUrl || item.url;
      group.append(option);
      if (window.GHUB_DATA) window.GHUB_DATA.projects[item.slug] = { title: item.title || item.name, url: item.url, inventoryOnly: true };
    }
    if (group.children.length) select.append(group);
  }).catch(() => {});
  const link = document.createElement('a'); link.href = '/bang-hang'; link.textContent = 'Bảng hàng các dự án ↗';
  const directory = document.querySelector('.project-directory');
  if (directory) directory.append(link);
})();
