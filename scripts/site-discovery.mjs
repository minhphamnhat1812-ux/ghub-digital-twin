const origin = new URL(process.env.PUBLIC_SITE_ORIGIN || 'https://nguyentuyenbds.com').origin;
const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const names = {
  mgc: 'Masteri Grand Coast · Ocean Park 2',
  vgp: 'Vinhomes Green Paradise · Cần Giờ',
  parkland: 'The Parkland · Imperia Ocean City',
  cityon: 'The CityOn · Imperia Ocean City',
  maison: 'Maison Privée · Ciputra',
  kingpark: 'Vinhomes King Park · Bắc Ninh'
};

export function discoveryPages(pages, projectByPage, projects) {
  return pages.filter(file => file !== 'admin.html').map(file => {
    const project = projectByPage.get(file);
    const portal = file === 'index.html';
    const heading = portal ? 'Sa bàn 2D/3D các dự án' : names[project] || projects[project].title;
    const title = heading + ' | Nguyễn Tuyến BĐS';
    const description = portal
      ? 'Chọn dự án để khám phá sa bàn 2D/3D, xem phân khu, tìm mã căn và tra cứu quỹ căn.'
      : (project === 'oceanpark'
        ? 'Khám phá sa bàn Vinhomes Ocean Park từ bản vẽ tổng mặt bằng. Chuyển giữa bản vẽ 2D, sa bàn 3D và nền vệ tinh.'
        : 'Khám phá sa bàn ' + heading + '. Xem mặt bằng, tra cứu mã căn hoặc mã lô và theo dõi quỹ căn của dự án.');
    return { file, project, portal, title, heading, description, path: portal ? '/sa-ban' : '/' + file.slice(0, -5) };
  });
}

export function addDiscovery(html, page, pages) {
  const canonical = origin + page.path;
  const tags = [
    '<title>' + escape(page.title) + '</title>',
    '<meta name="description" content="' + escape(page.description) + '">',
    '<link rel="canonical" href="' + canonical + '">',
    '<meta property="og:type" content="website">',
    '<meta property="og:locale" content="vi_VN">',
    '<meta property="og:title" content="' + escape(page.title) + '">',
    '<meta property="og:description" content="' + escape(page.description) + '">',
    '<meta property="og:url" content="' + canonical + '">',
    ...(page.image ? ['<meta property="og:image" content="' + escape(new URL(page.image, origin)) + '">'] : [])
  ].join('\n');
  const headEnd = html.indexOf('</head>');
  const head = html.slice(0, headEnd)
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\b[^>]*\bname="description"[^>]*>\s*/gi, '')
    .replace(/<link\b[^>]*\brel="canonical"[^>]*>\s*/gi, '');
  let body = html.slice(headEnd);
  if (page.portal) {
    const links = pages.filter(entry => !entry.portal)
      .map(entry => '<li><a href="' + entry.path + '">' + escape(entry.heading) + '</a></li>').join('\n');
    body = body.replace('<!-- PROJECT_DIRECTORY -->', links);
  } else if (!/<h1(?:\s|>)/i.test(body)) {
    const brand = /<div(\s+class="brand-title"[^>]*)>([^<]+)<\/div>/i;
    body = brand.test(body) ? body.replace(brand, '<h1$1 style="margin:0">$2</h1>') :
      body.replace(/<body\b[^>]*>/i, '$&<h1 style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)">' + escape(page.heading) + '</h1>');
  }
  return head + tags + '\n' + body;
}

export function sitemap(pages) {
  const links = pages.map(page => '  <url><loc>' + origin + page.path + '</loc></url>').join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + links + '\n</urlset>\n';
}

export const robots = 'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ' + origin + '/sitemap.xml\n';
