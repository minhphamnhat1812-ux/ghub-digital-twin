(async function () {
  'use strict';
  const select = document.getElementById('inventoryProject');
  const message = document.getElementById('catalogStatus');
  const retry = document.getElementById('catalogRetry');
  let binding, projects;
  async function load() {
    retry.hidden = true; message.textContent = 'Đang tải danh mục…';
    try {
      const data = await window.InventoryCatalog.load(); projects = data.projects;
      select.replaceChildren();
      for (const item of projects) select.add(new Option((item.title || item.name) + (item.inventory ? ' · ' + item.total_units + ' căn' : ''), item.slug));
      const requested = new URLSearchParams(location.search).get('project');
      if (requested && !projects.some(p => p.slug === requested)) {
        message.textContent = 'Không tìm thấy dự án trong danh mục. Hãy chọn một dự án bên dưới.';
        retry.hidden = false;
      } else message.textContent = data.automatic ? (data.stale ? 'Nguồn tổng đang gián đoạn. Đang dùng bản dữ liệu gần nhất.' : 'Bảng hàng tự cập nhật từ nguồn tổng.') : 'Đang dùng bản dữ liệu đã nhập. Chờ kết nối nguồn tự động.';
      select.value = projects.some(p => p.slug === requested) ? requested : projects.find(p => p.inventory)?.slug || projects[0]?.slug;
      select.disabled = !projects.length;
      if (projects.length) showProject();
    } catch (error) { message.textContent = error.message; retry.hidden = false; }
  }
  function showProject() {
    const item = projects.find(p => p.slug === select.value);
    if (!item) return;
    const title = item.title || item.name;
    document.getElementById('inventoryTitle').textContent = title;
    document.title = 'Bảng hàng ' + title + ' | Nguyễn Tuyến BĐS';
    document.getElementById('hubAdmin').href = '/admin?project=' + encodeURIComponent(item.slug);
    const map = document.getElementById('hubMap');
    map.hidden = !item.url || item.url.startsWith('/bang-hang');
    if (!map.hidden) map.href = item.url;
    const url = new URL(location.href); url.searchParams.set('project', item.slug); history.replaceState(null, '', url);
    window.GHUB_DATA ||= { projects: {} }; window.GHUB_DATA.projects[item.slug] = { title };
    if (binding) binding.setProject(item.slug);
    else {
      binding = window.ProjectInventory.mount({ project: item.slug, title, embedded: true, toggle: document.getElementById('inventoryToggle') });
      binding.open();
    }
  }
  select.onchange = showProject;
  retry.onclick = load;
  await load();
})();
