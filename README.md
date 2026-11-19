# Bando · Phạm Duy Lực

Website: https://bando.phamduyluc.com. Vận hành, phát hành, backup và rollback: [docs/operations.md](docs/operations.md). Thương hiệu và liên hệ ở site_config.json.

# Phạm Duy Lực

Sa bàn bất động sản 2D/3D tương tác cho Vinhomes Olympic, Hanoi Seasons Garden, LUMIÈRE Essence Peak, Masteri Grand Coast, The Parkland, The CityOn, Alluvia City, Vinhomes Global Gate, Vinhomes Green Paradise, The Magnolia, Vinhomes King Park, Vinhomes Hải Vân Bay và Vinhomes Global Gate Hạ Long và Maison Privée Ciputra.

Website: [nguyentuyenbds.com](https://bando.phamduyluc.com). [Trang quản trị](https://bando.phamduyluc.com/admin). Tên miền được gắn vào Worker `nguyentuyenbds-map`; trang riêng Green Paradise tại `bando.phamduyluc.com` sử dụng Worker khác.

Repository private này đã kết nối Cloudflare Workers Builds: push vào `nguyentuyenbds` sẽ chạy kiểm tra, build và triển khai production. Secret quản trị nằm trong Cloudflare, không nằm trong repository.

## Quỹ căn Google Sheets theo dự án

Mở **Quỹ căn** trên sa bàn riêng hoặc sau khi chọn dự án ở bản đồ tổng hợp. Hai trang đọc cùng nguồn của dự án. Giá và trạng thái ở ô chi tiết dùng cùng dữ liệu với Quỹ căn. Sau khi đăng nhập quản trị, mở một căn và chọn **Sửa giá và trạng thái**. Bản chỉnh sửa lưu trên web và được ưu tiên khi hiển thị. Nút **Về dữ liệu đồng bộ** bỏ ghi đè trên web để dùng dữ liệu nguồn. Danh sách tự làm mới mỗi phút khi đang mở và giữ bản đồng bộ thành công gần nhất nếu nguồn tạm gián đoạn.

Trong **Quản trị → Quản lý căn & Bảng hàng**, chọn dự án, dán liên kết tab vào **Link Google Sheets bảng hàng** và bấm **Lưu và đồng bộ**. Máy chủ kiểm tra tab trước khi thay nguồn. Nguồn lưu trong Quản trị được ưu tiên. Nếu dự án chưa được cấu hình qua Quản trị, Worker dùng cấu hình Cloudflare bên dưới.

Trong **Settings → Variables and Secrets** của Worker, thêm secret `PROJECT_INVENTORY_SHEETS` chứa một đối tượng JSON. Mỗi khóa là mã dự án. `sheetId` là phần sau `/spreadsheets/d/` trong liên kết Google Sheets và `gid` xác định tab, kể cả tab có `gid=0`.

```json
{
  "kingpark": { "sheetId": "<ID Google Sheet King Park>", "gid": "0" },
  "vgp": { "sheetId": "<ID Google Sheet Cần Giờ>", "gid": "79996549" }
}
```

Mã dự án được hỗ trợ gồm `vinhomes`, `hsg`, `lep`, `mgc`, `parkland`, `cityon`, `alluvia`, `vgg`, `vgp`, `magnolia`, `maison`, `kingpark`, `hvb`, `vhhl` và `oceanpark`. Có thể dùng chung một tài liệu với tab riêng cho mỗi dự án. Để cấu hình độc lập, đặt secret `PROJECT_INVENTORY_SHEET_<MÃ_DỰ_ÁN_IN_HOA>` (ví dụ `PROJECT_INVENTORY_SHEET_MGC`) với JSON `{"sheetId":"…","gid":"…"}`. Secret riêng được ưu tiên cho dự án đó. Cấu hình cũ `KINGPARK_SHEETS_ID` và `KINGPARK_SHEETS_GID` vẫn dùng được nếu JSON chưa có mục `kingpark`.

Tab cần tải được dưới dạng CSV, có cột **Mã căn** hoặc **Mã lô** và **Giá bán** (VNĐ) hoặc **Giá gồm VAT và KPBT**. Nếu cột giá tổng của bảng MGC để trống, Quỹ căn hiển thị cột TTS đã gồm VAT và KPBT dưới nhãn **Giá TTS**. Có thể thêm **Loại hình**, **Diện tích đất** hoặc **Diện tích**, **DTXD**, **Hướng**, **Trạng thái** và **Hiển thị**. Chỉ kết nối bảng hàng được phép công khai. Các cột ngoài danh sách trên không xuất hiện trong API. Mã trùng bị bỏ qua. Hai bản đồ Olympic và Ocean Park hiển thị bảng hàng mà chưa định vị theo mã. Các dự án còn lại chỉ hiển thị mã khớp với danh mục sa bàn.

Bản triển khai Phạm Duy Lực nằm trên nhánh `nguyentuyenbds` và dùng dữ liệu quản trị riêng. Cấu hình GitHub Issues và tài liệu miền của kho dùng chung cho hai nhánh.

## Chạy cục bộ

Yêu cầu Node.js 22 trở lên.

```sh
npm ci
cp .dev.vars.example .dev.vars
# Điền tài khoản và các secret của riêng bạn vào .dev.vars.
npm run dev
```

Mở `http://127.0.0.1:3000`, quản trị tại `/admin`. Trên Windows có thể sao chép `.dev.vars.example` bằng File Explorer. Không có mật khẩu mặc định: `ADMIN_PASS` cần ít nhất 12 ký tự, `JWT_SECRET` ít nhất 32 ký tự. Tệp `.dev.vars` được Git bỏ qua. Dữ liệu cục bộ nằm trong `.wrangler/state`, tách biệt với dữ liệu production.

## Triển khai bằng Cloudflare Workers Builds

Ứng dụng sử dụng **Cloudflare Workers với Static Assets và SQLite Durable Object**, không chạy PHP hoặc Node HTTP server trên Cloudflare. Durable Object được tạo tự động bằng migration trong `wrangler.toml`; không cần tạo KV namespace thủ công.

1. Trong Cloudflare, mở **Workers & Pages**, chọn Worker `nguyentuyenbds-map` và kết nối repository GitHub private `minhphamnhat1812-ux/ghub-digital-twin` trong phần Builds. Nếu tạo ứng dụng mới, chọn **Workers**, không chọn Pages.
2. Chọn nhánh `nguyentuyenbds`, thư mục gốc repository.
3. Build command: `npm ci && npm run check && npm test && npm run build`.
4. Deploy command: `npx wrangler deploy`.
5. Node.js: `22` hoặc mới hơn.
6. Trong **Settings → Variables and Secrets** của Worker, tạo `ADMIN_USER`, `ADMIN_PASS`, `JWT_SECRET` dạng secret. Đây là cấu hình runtime, không đưa vào GitHub hoặc biến build công khai. Giữ nguyên các secret hiện có khi kết nối build.

Mỗi lần push vào `nguyentuyenbds`, Cloudflare build và triển khai. GitHub Actions tự chạy kiểm tra cú pháp, test và build thử. Không cần lưu Cloudflare API token vào repository khi dùng Workers Builds.

## Triển khai bằng CLI

```sh
npx wrangler login
npm run deploy
npx wrangler secret put ADMIN_USER
npx wrangler secret put ADMIN_PASS
npx wrangler secret put JWT_SECRET
```

Endpoint `/api/status` báo `persistent: true` khi lưu trữ đã sẵn sàng. Nếu chưa có secret, bản đồ vẫn xem được và đăng nhập trả `503`; không tự chuyển sang mật khẩu dự phòng.

## Kiểm tra

```sh
npm run check
npm test
npm run deploy:check
npx playwright install chromium
# Khởi động npm run dev trong terminal khác:
npm run test:browser
npm run test:projects
npm run test:prices-halong
npm run test:lowrise
npm run test:maison
npm run test:maison-layouts
npm run test:magnolia
```

Kiểm thử trình duyệt bao gồm tải dữ liệu theo dự án, chuyển đủ 14 dự án, tìm cả mã căn cuối bảng hàng, nhãn căn được chọn, tách lớp/điều khiển từng dự án, phục hồi bản đồ khi đổi nền, các showroom, đăng nhập, lưu thất bại và màn hình điện thoại. Ảnh kiểm tra nằm trong `test-results/`, không đưa vào Git.

Nhập mã căn/mã lô trong dự án đang chọn để xem chi tiết và bay đến vị trí. Có thể bỏ dấu, dấu chấm và dấu gạch nối khi tìm mã. Mã lô được vẽ trên mái khi phóng gần; căn được chọn có nhãn tương phản lớn. Dữ liệu tải theo dự án và tài nguyên dựng 3D của dự án cũ được giải phóng khi chuyển để giảm bộ nhớ. Giá bán chỉ mang tính chất tham khảo; hotline `099999999`.

Các vùng hiển thị giá và tiêu đề cột giá có dòng “Giá chỉ mang tính chất tham khảo”, kể cả sau khi đổi căn/lô hoặc mở bảng hàng. Số tiền vẫn được giữ nguyên.

Ảnh mặt bằng Hạ Long `vhhl_ground.jpg` là ảnh đầy đủ `tmb-full.jpg?v=6`. Bốn góc ảnh được suy ngược từ phép căn chỉnh `geo.toPlan` của dữ liệu gốc, có xoay theo mặt bằng; không dùng phạm vi của ảnh cắt `geo-tiles3`. Tọa độ của 4.690 lô được giữ nguyên. Kiểm thử căn chỉnh kèm mã kiểm tra ảnh để phát hiện việc thay/cắt ảnh mà chưa căn lại tọa độ.

The Magnolia xem mặt bằng tầng 2D ngay trong website. Khi chọn một tầng trong chế độ 3D, các căn hiển thị thành lát cắt ở cao độ nền, giữ chiều cao riêng của từng căn để camera phóng gần không xuyên qua sàn tầng trên. “Sa bàn 3D” hoặc “Toàn tòa” khôi phục đủ 33 tầng với cao độ gốc. Mã căn đang chọn được ưu tiên; các nhãn trùng nhau sẽ ẩn khi thu nhỏ. Thống kê lấy từ bảng hàng đang tải và cập nhật cùng giá/trạng thái CMS. Nhãn dùng vị trí màn hình riêng với hiệu ứng chọn để tránh nhảy về góc trang; lớp lấy ma trận chiếu không chạy vòng vẽ liên tục.

## Maison Privée

Trang `/maison_privee` đặt mô hình GLB nguồn tại `[105.801618, 21.079668]` (kinh độ, vĩ độ), giữ đơn vị mét và hướng của mô hình nguồn. `maison_metadata.json` chỉ chứa dữ liệu hiển thị: 490 căn (M: 308, P: 182), kèm 14 tham chiếu tầng trên duplex, loại căn, diện tích và tài liệu mô tả. Không tự gán giá hoặc tình trạng mở bán khi nguồn chưa có; mặc định hiển thị Liên hệ.

Mô hình GLB có tầng và kiến trúc. Nút Layout tầng mở sơ đồ 2D có vùng căn trích theo đường viền/màu nền của Artboard 11@4x.png, liên kết với mã căn. 9 mẫu layout bao phủ 65 tầng: M4–35 và P3–35. M3/P2 chưa có sơ đồ trong ảnh nên hiển thị thông báo, không suy diễn từ tầng khác. Giữ layout 2D theo tài liệu, không ép sơ đồ lên vị trí địa lý của mô hình GLB chưa được căn chỉnh từng căn. Nút cắt tầng hiển thị phần mô hình tới tầng đã chọn. Trang tổng cũng tải mô hình theo dự án và giải phóng tài nguyên khi chuyển dự án hoặc nền.

`src/maison_model.mjs` ghép hình học tĩnh theo vật liệu, ghép 1.634 mesh nguồn theo 24 vật liệu; các nhóm cảnh quan bên ngoài được tách để có thể bật/tắt. Mặc định ẩn cảnh quan dựng sẵn ngoài khu đất để nhìn nền địa lý. Mọi tam giác và kích thước nguồn được giữ nguyên. Bundle Three.js/GLTFLoader nằm trong tài sản phát hành. File Blender, bản sao lưu, PDF và tài liệu nguồn không được đưa vào gói website.

## Cấu trúc và dữ liệu

- `index.html`, `app.js`: bản đồ tổng hợp; chỉ tải dữ liệu dự án được chọn.
- Các trang `*.html` của từng dự án: showroom riêng.
- `admin.html`: quản trị bảng hàng, CSV, điểm ghim, nội dung và lịch sử.
- `_worker.js`: API xác thực, kiểm tra dữ liệu và lưu giao dịch qua `CmsStore`.
- `scripts/build.mjs`: tạo `dist/` từ danh sách tài sản cho phép, nén JavaScript/CSS, kiểm tra giới hạn 25 MiB/tệp.
- `cms_db.json`: dữ liệu khởi tạo chỉ được đóng gói bên trong Worker; `cms_db.json` và `cms_state.js` không được phát hành thành tài sản công khai. Sau lần chỉnh sửa đầu, dữ liệu trên Cloudflare được giữ trong Durable Object qua các lần deploy.
- Những thư mục cũ như `hostinger_deploy`, mã PHP, tệp thử nghiệm, ảnh kiểm tra, bộ cài và ZIP không được đưa vào Git hoặc gói website.

Các bản đồ nền, thư viện CDN, ảnh phối cảnh từ xa và tour 360° phụ thuộc dịch vụ bên ngoài. Bảng hàng ban đầu là dữ liệu của dự án nguồn; cần đối chiếu thông tin bán hàng thực tế trước khi sử dụng thương mại.

## Bảo vệ dữ liệu

Bảng hàng, giá và thông tin cần vẽ bản đồ tiếp tục công khai. Vì trình duyệt phải nhận những dữ liệu này để hiển thị, không thể ngăn hoàn toàn người xem trích xuất chúng bằng công cụ trình duyệt.

Trang bản đồ không có nút xuất GeoJSON hoặc các hàm xuất CSV/JSON hàng loạt. API công khai chỉ trả các trường được cho phép để hiển thị; ghi chú nội bộ, thông tin khách hàng, cấu hình kết nối và nhật ký quản trị chỉ nằm ở máy chủ hoặc phiên quản trị. Ngay cả khi gửi token quản trị, `/api/cms` và `/api/cms/state` vẫn chỉ trả bản công khai; bản đầy đủ chỉ có ở `/api/admin/session` sau xác thực.

Quá trình build loại bỏ thông tin đội ngũ, số điện thoại/email nội bộ và các trường riêng khỏi dữ liệu bản đồ phát hành. Các tệp nguồn/cấu hình, bản sao lưu và secret không nằm trong `dist/`; hai URL CMS cũ trả 404. Xuất CSV/JSON ở trang quản trị luôn kiểm tra lại phiên với máy chủ. Preview URL được tắt.

Các URL tile chi tiết cũ của Alluvia, Global Gate và Green Paradise trả 404 tại thời điểm kiểm tra. Bản này dùng ảnh mặt bằng cục bộ đi kèm để hiển thị nền, giữ nguyên lớp hình học 3D và tránh lỗi CORS/request lặp từ các nguồn tile đó.

Layout Maison: `maison_layouts.json` ghi khung crop, polygon và SHA256 ảnh gốc/ảnh WebP cho 50 vùng. Mỗi vùng duplex tầng trên tham chiếu cùng mã căn tầng dưới; lọc tầng dùng toàn bộ dải tầng của căn. Theo slide đào tạo trang 63, tổng căn thực là 308 + 182 = 490; 14 dòng (Upper) trong JSON cũ là tham chiếu tầng trên, không phải căn riêng. P35-01 là PH1, P35-02 là PH2 theo sơ đồ.

## Ocean Park: mã và ranh lô trên 3D

Các mặt lô 3D dùng ảnh gốc của tổng mặt bằng làm texture, giữ nguyên chữ mã lô và diện tích thay vì che bằng màu đặc. Khi phóng gần, cả 2D lẫn 3D tải ảnh chi tiết theo vùng đang xem; mặt lô đi qua biên tile được cắt và ánh xạ UV theo cùng hệ tọa độ PDF để không lệch hoặc kéo giãn chữ. Cache giới hạn 10 tile, dùng lại cho mặt đất 2D và mặt lô 3D. Chọn vùng lô hoạt động ở cả hai chế độ; viền chọn theo độ nổi khối và được xóa khi về toàn cảnh.

Hiện có **2.107 vùng hình học**, còn danh mục của tài liệu ghi **2.425 căn**. Hai con số không thể dùng để suy ra số mã còn thiếu: vùng hình học chưa được đối soát một-một với căn, bản vẽ có cả vùng đánh dấu và các dãy bổ sung. Mã trên ảnh chưa phải danh sách có thể tìm kiếm. Không tự điền mã hoặc tạo thêm lô để khớp tổng số. Chế độ mặc định **Vệ tinh 3D** căn lớp lô lên Esri World Imagery, có nút bật/tắt lớp lô để đối chiếu. Sáu giao lộ được đối chiếu bằng mắt giữa bản vẽ và ảnh vệ tinh có tọa độ, tạo phép affine PDF → Web Mercator trong `src/oceanpark_calibration.json`. Sai số RMS tại các điểm dùng để căn là 14,03 m (không phải kiểm định độc lập hay độ chính xác địa chính). Hồ sơ có nguồn ảnh, extent, điểm tham chiếu và sai số; bản vẽ 2D và chiều cao mô phỏng được giữ nguyên. Ảnh vệ tinh có thể khác thời điểm bản vẽ. Danh mục mã căn đầy đủ vẫn chưa được đối soát. Kiểm tra bằng `npm run test:oceanpark-geo`; thêm `?view=plan` để mở trực tiếp sa bàn PDF.
