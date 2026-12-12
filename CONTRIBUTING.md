# Đóng góp cho LUK-TK Digital Twin

Chào mừng bạn góp sức cải thiện sa bàn 2D/3D. Nếu mới làm quen với dự án, bạn có thể kiểm tra một showroom trên điện thoại, cải thiện tài liệu cài đặt hoặc bổ sung kiểm thử cho thao tác tìm mã căn.

## Chạy trên máy của bạn

Cài Git và Node.js 22 trở lên. Fork kho trên GitHub rồi thay `<ten-github>` bằng tên tài khoản của bạn.

~~~sh
git clone https://github.com/<ten-github>/ghub-digital-twin.git
cd ghub-digital-twin
npm ci
npm run dev
~~~

Mở [bản đồ cục bộ](http://127.0.0.1:3000). Cấu hình quản trị chỉ cần khi kiểm tra `/admin`. Sao chép [`.dev.vars.example`](.dev.vars.example) sang `.dev.vars`, đặt thông tin đăng nhập cục bộ và khởi động lại máy chủ. Dùng mật khẩu từ 12 ký tự và `JWT_SECRET` ngẫu nhiên từ 32 ký tự. Trên PowerShell, sao chép bằng `Copy-Item .dev.vars.example .dev.vars`.

## Tìm nơi cần sửa

| Phần | Tệp bắt đầu |
| --- | --- |
| Bản đồ tổng hợp và chuyển dự án | [`index.html`](index.html), [`app.js`](app.js) |
| Ghép mã căn với dữ liệu sa bàn | [`project_data_adapter.js`](project_data_adapter.js), [`inventory_geometry.js`](inventory_geometry.js) |
| Quỹ căn và đồng bộ nguồn dữ liệu | [`project_inventory.js`](project_inventory.js), [`inventory.mjs`](inventory.mjs) |
| Quản trị và API | [`admin.html`](admin.html), [`_worker.js`](_worker.js) |
| Kiểm thử | [`tests/`](tests/) và các lệnh trong [`package.json`](package.json) |

Với dữ liệu hoặc hình ảnh dùng để minh họa, hãy dùng mẫu giả lập hoặc tài nguyên bạn được phép chia sẻ. Giữ thông tin khách hàng, bảng hàng nội bộ, dữ liệu đăng nhập và tệp `.dev.vars` ngoài issue, pull request và commit.

## Báo lỗi hoặc gửi thay đổi

1. Tìm trong [GitHub Issues](https://github.com/minhphamnhat1812-ux/ghub-digital-twin/issues) trước khi mở issue mới. Khi báo lỗi, ghi rõ dự án, chế độ 2D/3D, trình duyệt hoặc thiết bị, các bước tái hiện, kết quả thực tế và kết quả mong đợi. Với đề xuất, mô tả nhu cầu và luồng sử dụng.
2. Tạo nhánh từ `main` trên fork. Mỗi pull request nên tập trung vào một thay đổi để người duy trì dễ kiểm tra.
3. Chạy các lệnh bên dưới. Với thay đổi giao diện, mở bản đồ cục bộ, thử luồng đã sửa và đính kèm ảnh nếu giúp người duy trì xem lại. Xem [mục kiểm tra trong README](README.md#kiểm-tra) để chọn bài kiểm thử trình duyệt phù hợp.
4. Mở pull request vào `main`. Ghi rõ phần đã đổi, cách kiểm tra và issue liên quan.

~~~sh
npm run check
npm test
npm run build
~~~

Để chạy bài kiểm thử trình duyệt tổng quát, cài Chromium bằng `npx playwright install chromium`, giữ `npm run dev` chạy ở terminal khác rồi chạy `npm run test:browser`.

## Quyền sử dụng tài nguyên

Kho hiện chưa có tệp giấy phép cấp quyền tái sử dụng cho toàn bộ nội dung. Hỏi người duy trì trước khi phân phối lại mã hoặc sử dụng mặt bằng, mô hình 3D, hình ảnh và dữ liệu của các dự án trong sản phẩm khác.
