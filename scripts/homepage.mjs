const arrow = '<span aria-hidden="true">↗</span>';
export const homepage = {
  path: '/',
  image: '/vhhl_home.webp',
  title: 'Nguyễn Tuyến BĐS | Sa bàn 3D và bảng hàng bất động sản',
  description: 'Khám phá các dự án bất động sản trên sa bàn 2D/3D, tra cứu mã căn, mã lô và bảng hàng. Tư vấn Zalo 0852 105 555.'
};
const details = {
  vhhl: ['Quảng Ninh', 'Mặt bằng ven vịnh với các phân khu biệt thự, nhà phố và tiện ích.', 'vhhl_home_mobile.webp'],
  vgp: ['Cần Giờ, TP.HCM', 'Khám phá đô thị biển, mặt bằng thấp tầng và tour 360°.', 'vgp_pv_tongthe_a.jpg', 'Phối cảnh tổng thể'],
  vgg: ['Đông Anh, Hà Nội', 'Tra cứu các phân khu tại Cổ Loa và khu vực Trung tâm Triển lãm Quốc gia.', 'vgg_center-avenue-1.jpg', 'Phối cảnh'],
  maison: ['Ciputra, Hà Nội', 'Xem mô hình tòa tháp, mặt bằng tầng và chi tiết căn hộ.', 'maison_hero.webp', 'Phối cảnh'],
  alluvia: ['Văn Giang, Hưng Yên', 'Khám phá biệt thự và liền kề tại phân khu Alluvia Onsen.', 'alluvia_dl-pc.jpg', 'Phối cảnh'],
  mgc: ['Ocean Park 2, Hưng Yên', 'Xem vị trí các tòa tháp, mặt bằng tầng và quỹ căn.', 'mgc_ground.webp'],
  oceanpark: ['Gia Lâm, Hà Nội', 'Xem tổng mặt bằng và chuyển giữa nền quy hoạch, vệ tinh và mô hình 3D.', 'oceanpark_plan.webp'],
  vinhomes: ['Hà Nội', 'Khám phá các phân khu và hệ thống giao thông của khu đô thị thể thao.', 'phoi-canh-the-thao.webp'],
  hsg: ['Hà Nội', 'Tra cứu các tòa L1, L2, mặt bằng tầng và quỹ căn.', null],
  lep: ['Đông Anh, Hà Nội', 'Xem mặt bằng và căn hộ tại hai tòa Peak I và Peak II.', null],
  parkland: ['Imperia Ocean City, Hưng Yên', 'Xem vị trí tòa tháp, tiện ích nội khu và quỹ căn.', 'parkland_wide_00.webp'],
  cityon: ['Imperia Ocean City, Hưng Yên', 'Khám phá tháp A2, các tầng và vị trí căn hộ.', 'cityon_fx_a2.jpg'],
  magnolia: ['Long Biên, Hà Nội', 'Xem mô hình tòa tháp và mặt bằng các tầng.', 'magnolia_tower.jpg', 'Phối cảnh'],
  kingpark: ['Bắc Ninh', 'Khám phá các phân khu và định vị các lô đất trên bản đồ.', 'kingpark_ground.webp'],
  hvb: ['Đà Nẵng', 'Xem quy hoạch các phân khu ven vịnh Hải Vân.', 'hvb_ground.webp']
};

const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

export function renderHomepage(html, catalog) {
  const ranks = new Map(Object.keys(details).map((slug, index) => [slug, index]));
  const rank = project => ranks.get(project.slug) ?? ranks.size;
  const projects = [...catalog].sort((a, b) => rank(a) - rank(b));
  const cards = projects.map(({ slug, title, url }) => {
    const [location = '', description = '', image, caption] = details[slug] || [];
    const name = escape(title);
    const map = escape(url);
    const art = image ? `<div class="card-art"><img src="/${image}" loading="lazy" decoding="async" alt="">${caption ? `<small>${caption}</small>` : ''}</div>` : '';
    return `<article class="project-card" data-slug="${escape(slug)}" data-view="map">
      ${art}<div class="card-body">
        <p class="card-location">${escape(location)}</p>
        <h3>${name}</h3>
        <p>${escape(description)}</p>
        <div class="card-links"><a href="${map}" aria-label="Mở sa bàn ${name}">Mở sa bàn ${arrow}</a><a href="/bang-hang?project=${encodeURIComponent(slug)}" aria-label="Xem bảng hàng ${name}">Bảng hàng ${arrow}</a></div>
      </div>
    </article>`;
  });
  return html.replace('<!-- PROJECT_CARDS -->', () => cards.join('\n')).replace('<!-- MAP_COUNT -->', String(projects.length));
}
