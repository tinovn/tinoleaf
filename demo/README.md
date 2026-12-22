# `@tinoleaf/demo` — Bản dùng thử nhiều ngành chạy trong trình duyệt

Gói dựng trang tĩnh `https://tinoleaf.tino.page/demo` sử dụng trực tiếp bộ hiển thị thật (`renderer/src`) kết hợp với máy chủ giả trong bộ nhớ (`demo/src/server/`). Mọi thao tác lọc, tìm tiếng Việt không dấu, sắp xếp, tạo, sửa, sửa trực tiếp trong ô, xoá, khôi phục, chạy hành động tuỳ biến, đổi bộ màu và nhập/xuất CSV đều chạy thật trên trình duyệt mà không gọi mạng ngoài các tệp tĩnh. Tải lại trang (hoặc bấm **Đặt lại** ở ngăn bên phải) sẽ đưa dữ liệu về mặc định.

## Chạy và kiểm tra

```sh
# Chạy phát triển (Vite tại cổng 3760, đường dẫn http://127.0.0.1:3760/demo)
pnpm -C demo dev

# Kiểm tra mã nguồn, kiểu và toàn bộ ngành trong danh mục đối chiếu JSON Schema v1.20
pnpm -C demo lint
pnpm -C demo typecheck
pnpm -C demo test

# Dựng bản tĩnh ra demo/dist (base: /demo/, tệp có mã băm ở /demo/assets/)
pnpm -C demo build

# Xem thử bằng máy chủ tĩnh chuẩn Node (cổng mặc định 3761, kèm đúng header CSP như nginx)
pnpm -C demo preview -- --port 3761
```

## Cách thêm một ngành mới

Mỗi ngành nằm gọn trong `demo/src/industries/<ma-nganh>/` và chỉ chứa **khai báo có kiểu + hàm sinh dữ liệu thuần**, không viết giao diện React và không xử lý endpoint.

1. **Tạo thư mục `demo/src/industries/<ma-nganh>/`** (tham khảo mẫu `phong-kham/` và `kinh-doanh/`):
   - `seed.ts`: dùng các hàm có sẵn trong `demo/src/data/` (`createRng`, `demoPerson`, `demoOrganization`, `demoEmail`, `demoPhone`, `demoAddress`, `demoCode`, `vnd`, `addDays`, `workHoursIso`, `randomWorkHoursIso`) để sinh dữ liệu cố định theo hạt giống dựa trên `anchorDate`.
     - **Bắt buộc dữ liệu giả rõ ràng:** mọi email kết thúc bằng `@example.com`, mọi số điện thoại có dạng `0900 000 xxx`; tuyệt đối không sinh chuỗi giống số CCCD 12 số, mã số thuế thật, biển số xe thật, số tài khoản ngân hàng thật hay tên công ty/nhãn hiệu có thật.
     - **Khớp số liệu nội tại:** tổng hoá đơn bằng tổng dòng chi tiết, ngày kết thúc sau ngày bắt đầu, mọi khoá ngoại (`belongsTo`, `belongsToMany`) trỏ tới bản ghi có thật.
     - **Ảnh tĩnh:** cột `ImageColumn` (`rowMedia`) dùng các ảnh tĩnh có sẵn dưới `/demo/media/avatar-1.svg`..`avatar-6.svg` hoặc `/demo/media/service-1.svg`..`service-2.svg`. Nếu resource khai báo `ImageEntry` trong `infolist`, bước `pnpm -C demo build` (`scripts/emit-infolist-files.mjs`) sẽ tự sinh tệp ảnh PNG tĩnh tương ứng cho các bản ghi mẫu đã seed.
   - `resources.ts`: khai báo danh sách `DemoResourceSpec[]` (bảng chính `60–120` dòng, tối đa 7 cột hiện sẵn ở 1440 px, `belongsTo`, `tabFilter`, `listKpis` kèm `charts` chi tiết đóng sẵn, `table.quick_view: true` kèm `quickViewInfolist`/`quickViewActions` tuỳ chọn, `recordTitle` để hiện dạng `"MÃ · Tên"`, `infolistEntryVisible` để ẩn mục không áp dụng trên trang xem, `actions`, `form`, `infolist`, `relations`, `beforeSave`).
   - `index.ts`: gọi `defineIndustry({ ... })` khai báo `shortName` (tối đa 12 ký tự cho thanh bên, ví dụ `"Phòng khám"`; không đặt `area` hay `environmentLabel` để thanh trên không tràn), `appearance` (bộ màu `palette`, phông chữ `font`, kiểu góc `corners`), `navigation`, `dashboard` (mọi ô số liệu và biểu đồ phải tính động từ `ctx.db` và `ctx.period`), `resources`, `customPages` và `seed`.
2. **Đăng ký vào `demo/src/industries/catalog.ts`:**
   Thêm một mục vào mảng `DEMO_INDUSTRIES` (kèm `shortName` và `load: () => import("./<ma-nganh>/index.ts")`) để Vite tách ngành thành một chunk riêng tải theo yêu cầu.
3. **Chạy `pnpm -C demo test`:**
   Bộ test `src/server/industry-contract.test.ts` tự động duyệt qua mọi ngành trong `DEMO_INDUSTRIES`, kiểm tra tính tất định của `seed`, quy tắc email/điện thoại/khoá ngoại, và đối chiếu toàn bộ phản hồi API của ngành mới với `schema/v1/tinoleaf.schema.json` bằng `Ajv2020`.

## Các endpoint đã giả lập (`demo/src/server/`)

| Nhóm | Endpoint | Ghi chú |
|---|---|---|
| Phiên & Tài khoản | `POST _login`, `POST _login/2fa`, `POST _logout`, `POST _forgot-password`, `POST _reset-password`, `GET _me` | Vào thẳng đã đăng nhập sẵn; đăng xuất ra màn có `demo_logins`; không lưu mật khẩu người dùng gõ |
| Hồ sơ bảo mật | `POST _profile/password`, `POST _profile/2fa/setup`, `POST _profile/2fa/confirm`, `POST _profile/2fa/recovery-codes`, `DELETE _profile/2fa`, `GET _profile/sessions`, `POST _profile/sessions/revoke-others` | Mã TOTP mẫu `123456` và 8 mã khôi phục trong bộ nhớ |
| Lược đồ trang | `GET _schema?page=` | Hỗ trợ `dashboard`, `list` (kèm `quick_view` + `list_kpis`), `create` (kèm `create_another`), `view`, `edit`, `custom`, `cluster`, `profile` |
| Bảng & Lối tắt | `GET _rows/{resource}`, `GET _tab-counts/{resource}`, `GET\|POST _views/{resource}`, `PATCH\|DELETE _views/{resource}/{id}`, `GET\|PUT\|DELETE _table-preferences/{table_key}` | Tìm không dấu (cả cột `belongs_to`), lọc `select`/`ternary`/`date_range`, câu điều kiện `?rules=` AND/OR, sắp xếp, phân trang, tổng cột `summaries` |
| Bản ghi & Ô | `GET _infolist/{resource}/{key}`, `GET\|POST _records/{resource}`, `PATCH\|DELETE _records/{resource}/{key}`, `PATCH _records/{resource}/{key}/_cell`, `POST _records/{resource}/_reorder` | Kiểm `422` theo trường (kể cả `Repeater` 2 tầng, `visible_when`, `disabled_when`), kiểm sửa trùng `409 RecordConflictError`, xoá mềm/khôi phục/xoá hẳn |
| Lựa chọn & Quan hệ | `GET _options/{resource}/{field}`, `POST _options/{resource}/{field_path}`, `GET _relations/{resource}/{key}/{relation}/_rows`, `POST\|PATCH\|DELETE _relations/.../_records`, `POST _relations/.../_reorder`, `GET _relations/.../_attach-options`, `POST _relations/.../_attach`, `POST _relations/.../_detach` | Quan hệ `has_many` và `belongs_to_many`, lựa chọn phụ thuộc `depends_on` |
| Hành động & Số liệu | `POST _action/{resource}/{action}`, `GET _widgets/{id}`, `GET _list-kpis/{resource}` | Tính trực tiếp từ dữ liệu hiện có trong bộ nhớ theo kỳ và so với kỳ trước |
| Trang tuỳ biến | `GET _pages/{page}/_tables/{block}`, `GET\|PUT _pages/{page}/_forms/{block}`, `GET\|POST _pages/{page}/_forms/{block}/_options/{field}`, `POST _pages/{page}/_actions/{action}` | Hỗ trợ đủ 3 loại khối `widgets`, `table`, `form` |
| Tìm kiếm, Thông báo, Ngữ cảnh | `GET _search?q=`, `GET _notifications`, `POST _notifications/{id}/read`, `POST _notifications/read-all`, `GET\|PUT _context` | Tìm kiếm toàn cục `⌘K`, chuông thông báo, chọn cơ sở/đơn vị làm việc |
| CSV & Tải tệp | `GET _export/{resource}`, `GET _import/{resource}/template`, `POST _import/{resource}`, `POST _uploads/{resource}/{field}` | Xuất CSV có BOM + chống công thức độc, nhập CSV giao dịch toàn cục, tải tệp giữ metadata trong bộ nhớ và trỏ về tệp tĩnh thông báo dùng thử |
