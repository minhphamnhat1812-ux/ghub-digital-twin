# Vận hành Bando Phạm Duy Lực

Website: https://bando.phamduyluc.com · nhánh bando. Liên hệ do chủ website cung cấp: 099999999.

## Phát hành

Đẩy thay đổi vào nhánh bando. Workflow Bando staged release kiểm tra cú pháp, kiểm thử, build, chạy workerd thật và kiểm thử 14 bản đồ trên Chromium. Artifact release có manifest SHA-256 cho từng tệp và commit nguồn. Hai job triển khai dùng cùng artifact; không build lại cho production. Chỉ phát hành production sau staging và smoke thành công; commit cũ đã bị thay thế trên nhánh sẽ không được phát hành. Concurrency bando-release không hủy một lần phát hành đang chạy.

Staging: https://bando-map-staging.minh-phamnhat1812.workers.dev
Production Worker: https://bando-map.minh-phamnhat1812.workers.dev
Hai CMS_STORE là namespace SQLite riêng; không dùng dữ liệu sản xuất để thử ghi. Trang staging là URL công khai, quản trị và các endpoint riêng đều yêu cầu đăng nhập.

Không bật Cloudflare Builds cho hai Worker Bando. GitHub Actions là nơi duy nhất tự động ghi production. Các website map.phamduyluc.com, nguyentuyenbds.com, hieuhobds.com giữ quy trình hiện tại.

## Nguồn bảng hàng

Admin → chọn dự án → Link Google Sheets để cấu hình nguồn riêng. Nguồn tổng Apps Script cấu hình ở Admin; chỉ xuất các trường công khai. Quỹ căn giữ snapshot tốt gần nhất khi nguồn lỗi; làm mới ở nền và coalescing trong Durable Object. fetchedAt/lastGoodAt là thời điểm tải thành công; sourceUpdatedAt null nếu nguồn CSV hoặc Apps Script không cung cấp rõ thời gian sửa Sheet; không suy diễn từ thời gian API trả dữ liệu. syncedAt của CSV không chứng minh lúc nguồn được chỉnh sửa. Danh mục nguồn và trình duyệt có TTL 120 giây; nguồn Sheet riêng 60 giây.

Sửa giá/trạng thái trên web ưu tiên hơn nguồn đồng bộ. Nút Về dữ liệu đồng bộ bỏ override. Mỗi lần lưu kiểm tra revision trong transaction; HTTP 409 yêu cầu tải lại để xem dữ liệu mới, tránh ghi đè thay đổi của người khác. CSV kiểm tra mã trùng/không có trong dự án, giá VNĐ, diện tích và có bước xem trước trước khi ghi.

## Sao lưu và phục hồi

Admin → Lịch sử → Sao lưu mã hóa tạo JSON AES-256-GCM có site/schema/thời gian và kiểm tra toàn vẹn. Không lưu khóa giải mã trong artifact hay GitHub. CMS, override và cấu hình nguồn được sao lưu; snapshot từ Sheet có thể tải lại. Bản sao lưu gồm revision CMS và cấu hình đọc tại thời điểm riêng, không phải transaction chung giữa các Durable Object.

Admin → Xem trước khôi phục → chọn đúng bản sao lưu → xem thời gian/phạm vi → Khôi phục CMS. Thao tác kiểm tra revision, tăng revision mới và ghi lịch sử. Nguồn Sheet đang hoạt động được giữ nguyên; khi cần phục hồi nguồn, giải mã bản sao lưu bằng khóa đã giữ và nhập lại link trong Admin để kiểm tra quyền/định dạng. Không khôi phục namespace sản xuất để thử nghiệm.

Workflow Bando operations ở nhánh mặc định main chạy backup lúc 01:23 giờ Việt Nam mỗi ngày. GitHub OIDC ngắn hạn chỉ cho đúng repository ID, main và đúng workflow đọc ciphertext; không nhận JWT quản trị, khóa giải mã hay quyền sửa CMS. Bản hàng ngày giữ 7 ngày, bản Chủ nhật giữ 28 ngày. Cần theo dõi quota artifact riêng tư khi tăng dung lượng CMS.

Giữ bản khóa BACKUP_KEY ngoại tuyến trong kho mật khẩu của chủ website. Các khóa đã tạo nằm trong tệp cục bộ bị Git bỏ qua ở .wrangler/production-secrets.json; không chia sẻ tệp này hoặc tải lên issue. Mất khóa sẽ không giải mã được artifact cũ. Giữ khóa cũ khi xoay khóa.

## Giám sát

/api/health/live không đọc Google. /api/health/ready kiểm tra Durable Object. X-Request-ID, X-Release-ID và Server-Timing giúp tra một lần gọi. Logs chỉ chứa đường dẫn công khai hoặc nhóm /api/admin, trạng thái và thời gian; không log mật khẩu, JWT, URL Sheet hay nội dung bản sao lưu. Workers logs lấy mẫu 10%, traces 5%; không dùng số mẫu để đếm mọi lỗi.

Bando operations kiểm tra mỗi giờ, mở một issue có marker bando-incident khi lỗi và đóng khi phục hồi. Lịch GitHub có thể trễ; đây không phải hệ thống bảo đảm phát hiện tức thì. Theo dõi thêm Cloudflare dashboard nếu cần cảnh báo dưới một giờ. Báo cáo thực địa p75/LCP/INP cần dữ liệu người dùng thực; kiểm thử cục bộ không xác nhận SLO ngoài thực tế.

## Rollback

Trước lần chuyển tên miền đầu tiên: bando.phamduyluc.com trỏ Worker vinhomes-green-paradise; version 1f25f84a-d1be-47d8-887e-dbe4f4034399. Giữ Worker và namespace cũ nguyên vẹn để có thể gán domain lại khi cần.

Sau các lần phát hành Bando: xem Deployment của bando-map trong Cloudflare, chọn bản tốt trước đó hoặc chạy wrangler rollback với đúng Worker. Dữ liệu Durable Object không rollback cùng code. Trước rollback có thay đổi schema, kiểm tra tính tương thích và sao lưu. Build giữ hash JS/CSS của bản trước để tab đang mở tải được chunk; HTML revalidate, hash immutable. Rollback code cũ có thể cần giữ thêm chunk của bản vừa rút nếu tab đó vẫn mở; kiểm tra cả tab cũ và tab mới.

## Quota và khóa

Khóa deploy BANDO_CLOUDFLARE_API_TOKEN chỉ có Editor cho bando-map và bando-map-staging, hết hạn 17/02/2027. Gia hạn/đổi secret trước ngày hết hạn. Không cấp quyền DNS hoặc Worker khác cho CI. Token tạo/đổi phải theo quy trình xác nhận của chủ tài khoản.

Build chạy khi có commit; không chạy scraper Google bằng Colab hay máy cá nhân. Monitor giờ + backup ngày khoảng 775 job/tháng, cần kiểm tra phút Actions thực dùng và storage theo gói GitHub. Artifact release giữ 7 ngày, báo cáo/ứng viên ảnh 3 ngày. Không cam kết quota miễn phí luôn đủ; kiểm tra Billing/Usage khi bàn giao và định kỳ.

Optimizer CPU chạy theo hash đầu vào và lockfile, không thay dữ liệu hình học/căn. Ảnh ứng viên chỉ chấp nhận cùng kích thước, PSNR tối thiểu 38 dB và tệp nhỏ hơn; giữ ảnh gốc và manifest để đối chiếu. Không tự phát hành ứng viên từ workflow tối ưu ảnh.

## Tài liệu nền tảng đã kiểm tra

- https://developers.cloudflare.com/durable-objects/api/state/
- https://developers.cloudflare.com/workers/authorization/workers/
- https://developers.cloudflare.com/workers/observability/logs/workers-logs/
- https://docs.github.com/en/actions/concepts/security/openid-connect

Thư viện MapLibre 4.7.1 và Three 0.160.0 được phát từ cùng website; bản MapLibre tải khi build có SHA-256 cố định. Hàm hiển thị attribution được backport bộ lọc allowlist với snapshot thuộc tính để xử lý lớp lỗi GHSA-jrc7-96c5-q579 mà giữ tương thích engine 3D hiện có. Nguồn bản đồ nền vẫn là dịch vụ ngoài; nếu khởi tạo nền chậm, portal chuyển nền tối giản và tiếp tục hiển thị sa bàn.
