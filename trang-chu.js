(() => {
  'use strict';
  const grid = document.getElementById('project-grid');
  const search = document.getElementById('project-search');
  const filters = document.getElementById('home-filters');
  const count = document.getElementById('project-count');
  const empty = document.getElementById('project-empty');
  const more = document.getElementById('project-more');
  const pageSize = 6;
  const normalize = value => value.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();
  let limit = pageSize;
  let view = 'all';
  let loading = true;
  let inventoryUnavailable = false;

  const mapCards = [...grid.children].map(card => ({
    card,
    labels: [card.querySelector('h3').textContent, card.querySelector('.card-location').textContent].map(normalize)
  }));
  const mapSlugs = new Set(mapCards.map(({ card }) => card.dataset.slug));
  const cards = [...mapCards];

  function render() {
    const query = normalize(search.value);
    const matches = cards.filter(({ card, labels }) => (view === 'all' || card.dataset.view === view) && (!query || labels.some(label => ` ${label}`.includes(` ${query}`))));
    const shown = matches.slice(0, limit);
    const visible = new Set(shown);
    cards.forEach(item => { item.card.hidden = !visible.has(item); });
    const loadingInventory = loading && view === 'inventory';
    count.textContent = loadingInventory ? 'Đang tải dự án…' : `${matches.length} dự án`;
    empty.hidden = matches.length > 0 || loadingInventory;
    empty.textContent = inventoryUnavailable && view === 'inventory' ? 'Chưa tải được danh mục bảng hàng.' : 'Không tìm thấy dự án phù hợp.';
    more.hidden = matches.length <= limit;
    return shown;
  }

  filters.addEventListener('click', event => {
    const button = event.target.closest('button[data-view]');
    if (!button || button.dataset.view === view) return;
    view = button.dataset.view;
    limit = pageSize;
    for (const filter of filters.querySelectorAll('button')) filter.setAttribute('aria-pressed', String(filter === button));
    render();
  });
  search.addEventListener('input', () => { limit = pageSize; render(); });
  more.addEventListener('click', () => {
    const previousLimit = limit;
    limit += pageSize;
    render()[previousLimit]?.card.querySelector('a')?.focus();
  });
  document.getElementById('home-search').hidden = false;
  document.getElementById('home-pagination').hidden = false;
  filters.hidden = false;
  render();

  const inventoryCard = document.createElement('template');
  inventoryCard.innerHTML = '<article class="project-card inventory-card" data-view="inventory"><div class="card-body"><h3></h3><div class="card-links"><a>Xem bảng hàng <span aria-hidden="true">↗</span></a></div></div></article>';
  fetch('/api/projects', { signal: AbortSignal.timeout(8000) }).then(async response => {
    if (!response.ok) throw new Error('Không tải được dự án');
    const { projects } = await response.json();
    if (!Array.isArray(projects)) throw new Error('Danh mục không hợp lệ');
    const fragment = document.createDocumentFragment();
    const seen = new Set(mapSlugs);
    for (const item of projects) {
      if (!item || !item.inventory || typeof item.slug !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(item.slug) || seen.has(item.slug)) continue;
      const title = item.title || item.name;
      if (typeof title !== 'string' || !title.trim()) continue;
      seen.add(item.slug);
      const card = inventoryCard.content.firstElementChild.cloneNode(true);
      card.querySelector('h3').textContent = title;
      const link = card.querySelector('a');
      link.href = `/bang-hang?project=${encodeURIComponent(item.slug)}`;
      link.setAttribute('aria-label', `Xem bảng hàng ${title}`);
      cards.push({ card, labels: [normalize(title)] });
      fragment.append(card);
    }
    grid.append(fragment);
  }).catch(() => { inventoryUnavailable = true; }).finally(() => { loading = false; render(); });
})();
