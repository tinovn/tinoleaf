# Hợp đồng HTTP của Tinoleaf · schema v1

Hợp đồng giữa máy chủ Tinoleaf (bản Laravel for Rust bây giờ, bản Laravel Go sau) và renderer (React, `dist/` dùng chung). Mọi máy chủ phát **đúng** JSON này; renderer không biết máy chủ viết bằng ngôn ngữ gì.

- Gốc hợp đồng: `tinoleaf.schema.json` (JSON Schema 2020-12) và `fixtures/*.json`. Tệp này mô tả phần JSON Schema không nói được: route, thứ tự kiểm, mã lỗi, header.
- Kiểm tra: mỗi máy chủ có test so phản hồi thật với JSON Schema (Rust: `crates/tinoleaf/tests/schema_v1.rs` và test tích hợp; Go: `santhosh-tekuri/jsonschema`). Tên tệp fixture bắt đầu bằng tên `$defs` viết kebab (`page.shop-products-list.json` → `Page`).
- Đổi hợp đồng: theo luật ở `CHANGELOG.md` (chỉ thêm).

## 1. Quy ước JSON

| Điểm | Luật |
|---|---|
| Mã hoá | UTF-8; khoá `snake_case` |
| Loại nút | Thẻ `type` (`{"type": "money", ...}`); renderer gặp loại lạ thì bỏ qua nút đó |
| Trường tuỳ chọn | Không có thì **bỏ khoá**, không gửi `null`. Cờ `false` và mảng tuỳ chọn rỗng cũng bỏ (renderer coi thiếu = `false` / `[]`). Mảng bắt buộc (`data`, `navigation`, `columns`, `sections`, `fields`) luôn là mảng, kể cả `[]`. Go: trường tuỳ chọn dùng `omitempty`; slice bắt buộc khởi tạo `[]T{}` vì slice `nil` ra `null` |
| `null` | Chỉ ở: giá trị ô và trường khi CSDL lưu `null`; khoá phân trang `from`, `to`, `*_url`, `links[].url`, `links[].page` |
| Khoá bản ghi | Luôn là **chuỗi** (`"12"`, UUID, ULID): `_key`, `record_key`, `Record.key`, `Saved.key`, `ids[]`, `Me.id`, giá trị lựa chọn của quan hệ. Khoá không chứa `/` |
| Tiền | Số nguyên theo đơn vị nhỏ nhất (VND: đồng; USD: cent, `decimals: 2`), trong khoảng ±(2^53 − 1). Request và response như nhau. Renderer định dạng |
| Số khác | JSON number; renderer định dạng theo ngôn ngữ |
| Ngày | `YYYY-MM-DD` |
| Ngày giờ | RFC 3339 có múi giờ (`2026-12-14T05:33:43.984424Z` hay `+07:00`); renderer hiện theo `panel.timezone`, gửi lại RFC 3339 có múi giờ |
| Giá trị ô, mục xem | Chuỗi, số, boolean hoặc `null`; không mảng, không đối tượng (`Scalar`) |
| Giá trị trường form | `FieldValue`: `Scalar`, mảng chuỗi (`string[]`, tối đa 100 phần tử) cho trường chọn nhiều / thẻ, hoặc mảng phần tử lặp (`RepeaterItem[]`, mỗi phần tử là đối tượng ánh xạ tên trường con — cùng `item_key`/`lock_field` tuỳ chọn — sang `Scalar | string[] | RepeaterItem[]`) |
| Cột qua quan hệ | Khoá phẳng có dấu chấm (`"category.name": "Bánh kem"`), máy chủ điền giá trị |

## 2. Trang khung HTML và đường dẫn

`{path}` là tiền tố của panel (`/admin`). Mọi route dưới đây nằm trong nhóm `web` của app (phiên, cookie, CSRF).

- `GET {path}` và `GET {path}/{rest...}` (mọi đường dẫn con không bắt đầu bằng `_`) → `200` HTML, không cần đăng nhập:

```html
<!DOCTYPE html>
<html lang="{locale}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{brand.name}</title>
<link rel="stylesheet" href="{asset tinoleaf.css}">
<script type="module" src="{asset tinoleaf.js}"></script>
</head>
<body><div id="tinoleaf" data-boot="{Boot JSON, thoát HTML}"></div></body>
</html>
```

- Không script inline, không style inline trong khung. `data-boot` là `Boot` (`fixtures/boot.shop.json`): đủ để vẽ trang đăng nhập mà không gọi API.
- Chỉ cho bản demo công khai: panel đặt tài khoản demo (Rust `Panel::demo_login`, Go `Panel.DemoLogin`, tối đa 5) thì `Boot.demo_logins` liệt kê chúng (`fixtures/boot.demo.json`); trang đăng nhập điền sẵn tài khoản đầu và cho chọn tài khoản khác. Mật khẩu đi tới mọi người xem trang, nên panel thật không bao giờ đặt; không đặt thì máy chủ không phát trường này.
- Asset: tệp của bundle phục vụ ở `/vendor/tinoleaf/<tệp>?id=<băm>` bằng cơ chế tệp vendor của framework (Rust: `routing().assets` + `url::vendor_asset`; Go: `app.Assets` + `view.VendorAsset`). Bundle luôn có `tinoleaf.js` và `tinoleaf.css`. Khi panel chạy dưới đường dẫn con sau reverse proxy và đặt tiền tố tệp giao diện (Rust `Panel::asset_prefix`, Go `Panel.AssetPrefix`, mặc định rỗng), khung HTML đặt đường dẫn tương đối gốc `{asset_prefix}/vendor/tinoleaf/<tệp>?id=<băm>` để proxy bỏ `{asset_prefix}` trước khi chuyển vào `/vendor/tinoleaf/` của ứng dụng; đường ứng dụng phục vụ tệp giao diện không đổi.
- Đường dẫn của renderer và **page id** (phần sau `{path}/`, gửi ở `_schema?page=`):

| Trang | URL | page id |
|---|---|---|
| Đăng nhập | `{path}/login` | (không gọi `_schema`; vẽ từ `Boot`) |
| Tổng quan | `{path}` | `""` |
| Danh sách | `{path}/{resource}` | `products` |
| Tạo | `{path}/{resource}/create` | `products/create` |
| Xem | `{path}/{resource}/{key}` | `orders/1` |
| Sửa | `{path}/{resource}/{key}/edit` | `products/12/edit` |

## 3. Header renderer gửi và CSRF

- Mọi lệnh gọi API: `fetch` với `credentials: "same-origin"`, `Accept: application/json`; có thân JSON thì `Content-Type: application/json` (riêng tải tệp `multipart/form-data` như `_import`, `_uploads` để trình duyệt tự đặt `Content-Type` kèm boundary).
- `POST`, `PATCH`, `DELETE`: thêm `X-XSRF-TOKEN: decodeURIComponent(<cookie XSRF-TOKEN>)` khi có cookie đó. Renderer chỉ chép lại giá trị cookie, không giải mã (Go mã hoá cookie này, Rust không; cả hai tự kiểm).
- Máy chủ (middleware CSRF của framework, giữ nguyên): cho qua khi `Sec-Fetch-Site: same-origin`; nếu không thì kiểm `_token`, `X-CSRF-TOKEN` hoặc `X-XSRF-TOKEN`. Sai → `403`, header `X-CSRF-Error: token-mismatch`, thân `Error`. Hai framework giống hệt nhau.
- Renderer gặp `403` có `X-CSRF-Error: token-mismatch`: gọi `GET {path}/_me` (làm mới cookie), thử lại **một** lần; vẫn sai thì báo lỗi.

## 4. Endpoint

Quyền: **khách** = không cần đăng nhập; **panel** = đã đăng nhập (không thì `401`) và qua `view_panel` **và** `login_guard` của panel ở mọi request (không thì `403`; khoá tài khoản là chặn luôn phiên và cookie ghi nhớ đang có); **policy** = thêm quyền của resource (`view_any`, `view`, `create`, `update`, `delete`, và khi bật `soft_deletes`: `restore`, `force_delete`), mặc định từ chối. Bản ghi luôn lấy qua `query(user)` của resource: ngoài phạm vi người dùng thì `404` như không tồn tại. Trên resource có `soft_deletes`, mọi đường đọc mặc định (`_rows` không truyền `trashed`, `_options`, `related_titles`, `TableWidget`) đều tự lọc `deleted_at IS NULL`; xoá, xoá hàng loạt và custom action chỉ nhận bản ghi chưa xoá, bốn thao tác thùng rác chỉ nhận bản ghi trong thùng rác; trang sửa, trang xem, `GET`/`PATCH _records` vẫn mở được bản ghi trong thùng rác (kèm cờ `trashed`). **Quyền kiểm trước dữ liệu**: người không có quyền nhận `403`, không bao giờ thấy `422`.

| Method + URI | Quyền | Thân gửi | Thành công | Lỗi |
|---|---|---|---|---|
| `POST {path}/_login` | khách | `LoginRequest` | `204`, hoặc `200 LoginChallengeResponse` khi tài khoản bật xác thực hai bước | `422`, `429` |
| `POST {path}/_login/2fa` | khách có bước mật khẩu đang chờ trong phiên | `TwoFactorLoginRequest` | `204` | `422`, `429` |
| `POST {path}/_logout` | khách | — | `204` | — |
| `GET {path}/_me` | panel | — | `200 Me` | `401`, `403` |
| `GET {path}/_schema?page=` | panel; trang theo policy | — | `200 Page` | `401`, `403`, `404` |
| `GET {path}/_rows/{resource}` | panel + `view_any` | query §5 | `200 Rows` | `401`, `403`, `404`, `422` |
| `GET {path}/_infolist/{resource}/{key}` | panel + `view_any` + `view(record)` | — | `200 InfolistRecord` | `401`, `403`, `404` |
| `GET {path}/_records/{resource}/{key}` | panel + `view_any` + `view(record)` | — | `200 Record` | `401`, `403`, `404` |
| `POST {path}/_records/{resource}` | panel + `create` | `RecordInput` | `201 Saved` | `401`, `403`, `404`, `422` |
| `PATCH {path}/_records/{resource}/{key}` | panel + `update(record)` | `RecordInput` (trường vắng = giữ nguyên) | `200 Saved` | `401`, `403`, `404`, `422` |
| `DELETE {path}/_records/{resource}/{key}` | panel + `delete(record)` | — | `204` | `401`, `403`, `404` |
| `POST {path}/_records/{resource}/_reorder` | panel + `view_any`; `update` từng bản ghi | `ReorderRequest` (1–200 khoá không trùng) | `204` | `401`, `403`, `404`, `422` |
| `POST {path}/_action/{resource}/bulk_delete` | panel + `view_any`; `delete` từng bản ghi | `BulkActionRequest` (1–100 khoá) | `200 ActionResult` | `401`, `403`, `404`, `422` |
| `POST {path}/_action/{resource}/restore` | panel + `view_any` + `restore(record)` | `ActionRequest` (`{"key": "<key>"}`) | `200 ActionResult` | `401`, `403`, `404`, `422` |
| `POST {path}/_action/{resource}/bulk_restore` | panel + `view_any`; `restore` từng bản ghi | `BulkActionRequest` (1–100 khoá) | `200 ActionResult` | `401`, `403`, `404`, `422` |
| `POST {path}/_action/{resource}/force_delete` | panel + `view_any` + `force_delete(record)` | `ActionRequest` (`{"key": "<key>"}`) | `200 ActionResult` | `401`, `403`, `404`, `409`, `422` |
| `POST {path}/_action/{resource}/bulk_force_delete` | panel + `view_any`; `force_delete` từng bản ghi | `BulkActionRequest` (1–100 khoá) | `200 ActionResult` | `401`, `403`, `404`, `409`, `422` |
| `POST {path}/_action/{resource}/{action}` | panel + `view_any` (khi gắn bảng/bản ghi) + `can_run` của action | `ActionRequest` | `200 ActionResult` | `401`, `403`, `404`, `422` |
| `GET {path}/_options/{resource}/{field}?q=&record=&action=` | panel + (trường form quan hệ: `create`, có `record` thì `update` bản ghi đó; trường trong hộp thoại action khi có `action`: `can_run` của action; bộ lọc quan hệ của bảng: `view_any`) + `view_any` của resource đích | — | `200 Options` (≤ 50) | `401`, `403`, `404`, `422` |
| `GET {path}/_widgets/{id}?range=` | panel + quyền của widget (bảng: thêm `view_any` của resource) | query §5 (`range` cho `ChartWidget`) | `200 StatsData`, `200 TableWidgetData` hoặc `200 ChartWidgetData` | `401`, `403`, `404`, `422`, `500` |
| `GET {path}/_relations/{resource}/{key}/{relation}/_rows` | panel + cha `view_any`/`view(parent)` + con `view_any` | query §5 | `200 Rows` | `401`, `403`, `404`, `422` |
| `POST {path}/_relations/{resource}/{key}/{relation}/_records` | panel + cha `update(parent)` + con `create` (`has_many`) | `RecordInput` | `201 Saved` | `401`, `403`, `404`, `422` |
| `PATCH {path}/_relations/{resource}/{key}/{relation}/_records/{child_key}` | panel + cha `update(parent)` + con thuộc cha + con `update(child)` (`has_many`) | `RecordInput` | `200 Saved` | `401`, `403`, `404`, `422` |
| `DELETE {path}/_relations/{resource}/{key}/{relation}/_records/{child_key}` | panel + cha `update(parent)` + con thuộc cha + con `delete(child)` (`has_many`) | — | `204` | `401`, `403`, `404` |
| `POST {path}/_relations/{resource}/{key}/{relation}/_reorder` | panel + cha `view_any`/`view(parent)`/`update(parent)` + con `view_any`; `update` từng bản ghi con (`has_many`) | `ReorderRequest` (1–200 khoá không trùng) | `204` | `401`, `403`, `404`, `422` |
| `GET {path}/_relations/{resource}/{key}/{relation}/_attach-options?q=` | panel + cha `update(parent)` + con `view_any` (`belongs_to_many`) | `q` §5 | `200 Options` (≤ 50, bỏ dòng đã gắn) | `401`, `403`, `404`, `422` |
| `POST {path}/_relations/{resource}/{key}/{relation}/_attach` | panel + cha `update(parent)` + con thuộc `Child::query(user)` (`belongs_to_many`) | `AttachRequest` | `200 ActionResult` | `401`, `403`, `404`, `422` |
| `POST {path}/_relations/{resource}/{key}/{relation}/_detach` | panel + cha `update(parent)` (`belongs_to_many`) | `DetachRequest` (1–100 khoá) | `200 ActionResult` | `401`, `403`, `404`, `422` |
| `GET {path}/_export/{resource}` | panel + `view_any` + `can_export` | query §5 (`q`, `filter[...]`, `sort`, `dir`, `trashed`, hoặc `ids[]`) | `200 text/csv; charset=utf-8` (`Content-Disposition: attachment`, UTF-8 BOM) | `401`, `403`, `404`, `422`, `429` |
| `GET {path}/_import/{resource}/template` | panel + `create` + `can_import` | — | `200 text/csv; charset=utf-8` (dòng tiêu đề UTF-8 BOM) | `401`, `403`, `404` |
| `POST {path}/_import/{resource}` | panel + `create` + `can_import` | `multipart/form-data` (`file`: `.csv`) | `200 CsvImportResult` | `401`, `403`, `404`, `413`, `422`, `429` |
| `GET {path}/_search?q=` | panel | `q` §5 (`1..=100` ký tự; rỗng → `{"hits":[]}`) | `200 GlobalSearchResponse` (≤ 20) | `401`, `403`, `422`, `429` |
| `POST {path}/_uploads/{resource}/{field}` | panel + (`create`, hoặc `update(record)` khi có `?record={key}`) | `multipart/form-data` (`file`); query `record?` | `200 FileItem` (`value: "upload:<id>"`, `url: "{path}/_uploads/<id>"`) | `401`, `403`, `404`, `413`, `415`, `422`, `429` |
| `GET {path}/_uploads/{id}` | panel + người đã gửi tệp (ghi chú tạm đúng `panel.id`, `user.id`, chưa quá 2 giờ) | — | `200` luồng byte (header §7) | `401`, `403`, `404` |
| `GET {path}/_files/{resource}/{key}/{field}` | panel + `view_any` + `query(user)` + `view(record)` | query §5 (`index?` cho `multiple`) | `200` luồng byte (header §7) | `401`, `403`, `404` |
| `GET {path}/_notifications` | panel | query §5 (`unread_only?`) | `200 NotificationsListResponse` (≤ 50, mặc định 30) | `401`, `403`, `404` |
| `POST {path}/_notifications/{id}/read` | panel + chủ sở hữu `(panel_id, user_id)` | `{}` | `200 NotificationsUnreadCount` | `401`, `403`, `404` |
| `POST {path}/_notifications/read-all` | panel | `{}` | `200 NotificationsUnreadCount` (`{"unread_count":0}`) | `401`, `403`, `404` |
| `POST {path}/_profile/password` | panel + panel có hồ sơ | `PasswordChangeRequest` | `204` | `401`, `403`, `404`, `422`, `429` |
| `POST {path}/_profile/2fa/setup` | panel + hồ sơ có `two_factor` | `CurrentPasswordRequest` | `200 TwoFactorSetupResponse` | `401`, `403`, `404`, `422`, `429` |
| `POST {path}/_profile/2fa/confirm` | panel + hồ sơ có `two_factor` | `TwoFactorConfirmRequest` | `200 RecoveryCodesResponse` | `401`, `403`, `404`, `422`, `429` |
| `POST {path}/_profile/2fa/recovery-codes` | panel + hồ sơ có `two_factor` | `CurrentPasswordRequest` | `200 RecoveryCodesResponse` | `401`, `403`, `404`, `422`, `429` |
| `DELETE {path}/_profile/2fa` | panel + hồ sơ có `two_factor` | `CurrentPasswordRequest` | `204` | `401`, `403`, `404`, `422`, `429` |
| `GET {path}/_profile/sessions` | panel + hồ sơ có `sessions` + phiên lưu ở database | — | `200 SessionsResponse` (≤ 100) | `401`, `403`, `404` |
| `POST {path}/_profile/sessions/revoke-others` | panel + hồ sơ có `sessions` | `CurrentPasswordRequest` | `204` | `401`, `403`, `404`, `422`, `429` |

Chi tiết:

- **`_login`**, đúng thứ tự: (1) cắt khoảng trắng hai đầu email; tra người dùng bằng email đó như gõ (bảng người dùng của app quyết định so hoa thường), còn khoá bộ đếm theo tài khoản dùng email đã chuẩn hoá: dạng tương thích Unicode (NFKD), bỏ mọi dấu tổ hợp, `đ` → `d`, chữ thường, để `ADMIN@x`, `ádmin@x`, `a\u0301dmin@x` và `ａｄｍｉｎ@x` chung một bộ đếm (collation không phân biệt dấu và độ rộng chữ như MySQL `utf8mb4_0900_ai_ci` tìm ra cùng một người cho mọi cách viết đó); (2) giới hạn thử theo IP 20 lần / 15 phút (IP theo cấu hình proxy tin cậy của app; IPv6 tính theo dải `/64`), theo tài khoản **và** IP cùng lúc 5 lần / 15 phút (như starter kit của Laravel: người ở nơi khác chỉ biết email không khoá được chủ tài khoản), **và** theo tài khoản trên mọi IP 50 lần / 60 phút: **lấy lượt trước** khi kiểm mật khẩu, bằng phép nguyên tử của bộ đếm (Rust `rate_limit::attempt`), để các request song song không cùng lọt qua; hết lượt → `429` + `Retry-After`, không kiểm mật khẩu; (3) kiểm mật khẩu **không** giữ phiên (Rust `Auth::validate`, Go `auth.Validate`); (4) `view_panel` **và** `login_guard`; (5) sai ở (3) hay (4): lượt đã lấy được giữ (tính một lần sai), không giữ phiên, không đặt cookie ghi nhớ, trả **cùng một** `422` (`fixtures/validation-error.login.json`, chữ theo `panel.locale`) cho mọi nguyên nhân; (6) đạt: đổi id phiên, cookie ghi nhớ chỉ khi `remember: true`, xoá hai bộ đếm có tài khoản, `204` (lượt theo IP vẫn tính). Bộ đếm nằm ở cache store mặc định: store không giữ gì (`discard`) → app không khởi động; store chỉ trong tiến trình (`memory`) → cảnh báo lúc khởi động. Renderer sau đó gọi `_me`.
- **Xác thực hai bước ở `_login`**: chỉ khi ứng dụng có ít nhất một panel cùng kiểu người dùng khai hồ sơ có `two_factor` (một phiên dùng chung cho mọi panel, nên khi đó panel nào cũng hỏi mã). Sau bước (6) phần kiểm (mật khẩu đúng, `view_panel`, `login_guard`, đã xoá bộ đếm theo tài khoản), nếu người dùng đã bật xác thực hai bước: **chưa** đăng nhập; đổi id phiên, lưu bước chờ `{user_id, remember, expires_at = now + 5 phút}` dưới khoá `tinoleaf.{panel.id}.pending_2fa`, trả `200 {"two_factor_required": true}` (`LoginChallengeResponse`). Renderer chuyển sang ô nhập mã.
- **`_login/2fa`**, đúng thứ tự: (1) không có bước chờ hoặc đã quá hạn → xoá bước chờ, `422` `errors.code` "phiên đăng nhập đã hết hạn" (renderer quay về bước mật khẩu); (2) `code` rỗng → `422`; (3) lấy lượt trước khi kiểm: 5 lần / 5 phút theo IP **và** theo tài khoản; hết lượt → xoá bước chờ, `429` (phải nhập lại mật khẩu); (4) nạp lại người dùng theo id và kiểm lại `view_panel` + `login_guard` và việc còn bật xác thực hai bước (bị khoá hay tắt giữa hai bước → xoá bước chờ, `422` hết hạn); (5) mã có 10 ký tự chữ hoặc số là mã khôi phục (không phân biệt hoa thường, bỏ khoảng trắng và gạch), mỗi mã dùng một lần; mã 6 số theo RFC 6238 (SHA-1, 30 giây, nhận lệch một bước), mỗi bước thời gian chỉ nhận một lần (cập nhật có điều kiện `last_step < bước`, hai request cùng mã không cùng qua); sai → `422` `errors.code`, giữ bước chờ; (6) đạt: xoá bước chờ và bộ đếm theo tài khoản, đăng nhập (đổi id phiên, cookie ghi nhớ theo `remember` của bước mật khẩu), `204`. Không có panel nào bật thì route này không tồn tại.
- **`_profile/*` (trang hồ sơ, `page=profile`)**: chỉ có khi panel khai hồ sơ (`Panel::profile` / `Panel.Profile`; không thì `404`, và slug resource `profile` bị từ chối lúc khởi động). Mọi lệnh làm yếu hoặc đặt lại bảo mật tài khoản hỏi lại mật khẩu hiện tại: rỗng → `422 errors.current_password`, sai → `422`, quá 5 lần sai / 15 phút / người dùng → `429` (lần đúng xoá bộ đếm).
  - `password`: thứ tự kiểm `password` (bắt buộc, ít nhất `password_min_length` ký tự, mặc định 12, tối đa 72 byte vì bcrypt bỏ phần thừa), `password_confirmation` khớp, rồi mật khẩu hiện tại. Đạt: lưu băm mới qua framework (Rust `Auth::update_password`, Go `auth.UpdatePassword`): phiên này đổi id, các phiên khác của người dùng (driver database và memory) và cookie ghi nhớ hết hiệu lực.
  - `2fa/setup`: đang bật → `422 errors.code`; kiểm mật khẩu hiện tại; tạo bí mật 20 byte ngẫu nhiên mới (mã hoá bằng khoá ứng dụng trong bảng `tinoleaf_two_factor`, thay bí mật chưa xác nhận cũ), trả mã QR dạng `data:image/svg+xml;base64,` vẽ tại máy chủ (URI `otpauth://totp/{issuer}:{email}`) và bí mật chia nhóm 4 ký tự để gõ tay. Chưa bật cho tới khi xác nhận.
  - `2fa/confirm`: cần bí mật chưa xác nhận (không có → `422`); 5 lần / 5 phút / người dùng (`429`); mã đúng thì bật và trả 8 mã khôi phục dạng `XXXXX-XXXXX` (Crockford base32, lưu bằng băm mật khẩu), chỉ hiện một lần.
  - `2fa/recovery-codes`: cần đang bật (`422` nếu tắt) và mật khẩu hiện tại; 8 mã mới, mã cũ hết hiệu lực.
  - `DELETE 2fa`: mật khẩu hiện tại, rồi tắt (xoá dòng của người dùng).
  - `sessions`: chỉ khi hồ sơ có `sessions` **và** driver phiên là `database` (không thì `404`; `ProfileCapabilities.sessions` phản ánh cùng điều kiện). Đọc bảng phiên của cấu hình, các phiên của người dùng còn hạn (`last_activity ≥ now − lifetime`), mới nhất trước, tối đa 100. Không bao giờ gửi id phiên: `id` là HMAC-SHA256 bằng khoá ứng dụng của `"tinoleaf-session:" + id`, 16 byte đầu dạng hex (32 ký tự). `device` là "trình duyệt trên hệ điều hành" theo `panel.locale`; `current` đánh dấu phiên của request.
  - `sessions/revoke-others`: mật khẩu hiện tại, rồi lưu lại chính mật khẩu đó với băm mới (như `logoutOtherDevices` của Laravel): mọi phiên khác và cookie ghi nhớ hết hiệu lực, phiên này đổi id. Không có lệnh huỷ từng phiên.
  - Quên cả điện thoại lẫn mã khôi phục: người có quyền vào máy chủ chạy `tinoleaf:reset-2fa <email hoặc id>` (`--table` bảng người dùng, mặc định `users`).
- **`_logout`**: đăng xuất, huỷ phiên, đổi token CSRF; luôn `204`.
- **`_schema`**: `page.kind = list` có `table` (`header_actions` chỉ gồm các header action mà `can_run(user)` cho phép; khi bật xoá mềm phát `soft_deletes: true`; `csv_export` chỉ phát khi resource bật xuất CSV và thoả `can_export(user)`; `csv_import` chỉ phát khi resource bật nhập CSV và thoả `can_import(user)` lẫn `can_create(user)`); `create`, `edit` có `form` (dùng tab thì phát `sections: []` + `tabs`; section dùng `Fieldset` thì phát `fields: []` + `items`, không dùng thì bỏ `items`); `view` (`page={resource}/{key}` khi `key != "create"` và không bắt đầu bằng `_`) có `infolist` (resource không khai báo `infolist` → `404`); `dashboard` có `widgets` (bỏ khoá khi không còn widget nào người dùng được xem). Trang `edit` và `view` nạp bản ghi qua `query(user)` (không có → `404`; khi bản ghi đang trong thùng rác đặt `page.trashed: true`), kiểm `view_any` + `view` (trang `edit` kiểm thêm `update`: không được sửa bản ghi → `403`, người dùng mở trang `view`), chỉ phát `actions` gồm các custom action đầu trang mà `can_run(user, record)` cho phép, và chỉ phát `relations` gồm các `RelationManager` mà `ChildResource::can_view_any(user)` trả `true` (bỏ khoá khi rỗng; trên trang `view` mặc định ép `can.create = can.attach = can.detach = false` trừ khi khai `.allow_on_view()`). `global_search` chỉ phát khi panel có ít nhất một resource tìm toàn cục mà người dùng thoả `can_view_any(user)`; không thì bỏ khoá. `panels` chỉ phát khi ứng dụng đăng ký từ 2 panel trở lên và người dùng hiện tại qua cổng truy cập của ít nhất 2 panel (`minItems: 2`, panel đang mở có `current: true`); không thì bỏ khoá. `notifications` chỉ phát khi panel bật `database_notifications`; không thì bỏ khoá. `navigation` chỉ có mục người dùng mở được; `badge` tính mỗi lần gọi. `page.can` ẩn nút, máy chủ vẫn từ chối ở endpoint ghi. Trang danh sách: `can.create` là quyền tạo; `can.update`, `can.delete` chỉ cho biết bảng có action sửa, xoá (hoặc xoá hàng loạt); quyền của từng dòng ở `_can` (`_can.view` chỉ phát khi bảng có `ViewAction`; `_can.restore`, `_can.force_delete`, `_can.trashed` chỉ phát khi `true`; `_can.actions` chỉ phát khi bảng có custom row action; dòng đang trong thùng rác có `_can.delete = false` và mọi `_can.actions` là `false`).
- **`_rows`**: mỗi dòng chỉ có `_key`, `_can`, `media` tuỳ chọn (ánh xạ `column -> URL` bắt đầu bằng `/` cho các cột `ImageColumn`) và các khoá cột đã khai (kể cả khoá `description` của cột `text`); không lộ cột khác. Khi bảng bật `reorderable: true` và URL không truyền `sort`, `_rows` sắp mặc định theo cột thứ tự tăng dần, rồi theo khoá. Tham số `filter[name]=` rỗng nghĩa là không lọc theo `name` (cả `select` lẫn `ternary`), không phải `422` — cho phép người dùng xoá bộ lọc có `default` mà renderer vẫn giữ `filter[name]=` trên URL.
- **`_infolist` GET**: tách riêng khỏi `_records` để chỉ chiếu đúng các mục đã khai báo trong `Infolist` (không lộ trường chỉ có ở form); nếu resource không khai báo `infolist` → `404`. Tiêu đề quan hệ `belongs_to` điền sẵn dưới khoá phẳng có dấu chấm (`"customer.name": "Lan Nguyễn"`) qua `related_titles`, tôn trọng `can_view_any` và `query(user)` của resource đích như `_rows`. Khoá trong URL phải đúng dạng chuỗi của khoá, sai dạng hoặc ngoài `query(user)` → `404`.
- **`_records` GET**: `data` chỉ có trường của form (`FieldValue`: `Scalar`, mảng chuỗi ≤ 100 phần tử, hoặc mảng `RepeaterItem`); `labels` cho trường `select` không có `options` tĩnh; `multi_labels` ánh xạ `field -> { value: label }` cho trường `multi_select` không có `options` tĩnh; `files` ánh xạ `field -> FileItem[]` chứa URL xem trước cùng nguồn (`/_files/...`) cho các trường `file_upload`.
- **`_options`**: `{field}` là tên một trường `select`/`multi_select` có quan hệ của form, một trường quan hệ trong hộp thoại của custom action (khi truyền `?action=<name>`), hoặc một bộ lọc `select` có quan hệ của bảng (renderer gọi cho bộ lọc không có `options` tĩnh); tên khác → `404`. Có `record` thì chỉ xét trường của form hoặc hộp thoại action 1 bản ghi. Lựa chọn lấy qua `query(user)` của resource đích, sắp theo cột tiêu đề.
- **`_records` GET** và trang `edit` / `view`: khoá trong URL phải đúng dạng chuỗi của khoá (`12`, không `012` hay `12.0`), sai dạng → `404`. Trường `select` trả giá trị dạng chuỗi (như `Choice.value`). Tiêu đề trang `edit` / `view`: giá trị cột đầu của bảng khi đó là cột `text` của model, không thì nhãn resource kèm khoá.
- **`_records` tạo/sửa** (`POST`/`PATCH _records`, gồm cả `_relations/.../_records`):
  - **Trường có `visible_when` và `disabled_when`:** máy chủ (cả form chính, form `RelationManager` và hộp thoại action) đánh giá theo thứ tự cố định: (1) gộp trạng thái từ giá trị đang lưu (khi sửa) hoặc `default`/trống (khi tạo và ở hộp thoại action), đè bằng giá trị gửi lên của các trường không bị khoá tĩnh; (2) tính `visible_when` theo thứ tự phụ thuộc (không chu trình), giá trị của trường đang ẩn tính là `null` khi đánh giá các điều kiện khác; (3) tính `disabled_when` trên trạng thái đó. Khi lưu, giá trị gửi lên của trường đang ẩn hoặc bị khoá đều bị bỏ qua: ở cấp form, sửa giữ giá trị đang lưu, tạo (và hộp thoại action) dùng `default` hoặc để trống; bên trong phần tử Repeater, khoá con của trường đang ẩn bị bỏ khỏi phần tử, còn trường bị khoá giữ giá trị đang lưu ở phần tử cũ hoặc dùng `default`/bỏ ở phần tử mới.
  - **Trường `json`:** nhận và trả giá trị dạng chuỗi văn bản JSON (`FieldValue` chuỗi); chuỗi sai cú pháp JSON hoặc vượt quá `65536` byte (UTF-8) trả `422` (`ValidationError`) ở khoá của trường; khi đọc (`GET _records`, `GET _infolist`) máy chủ trả chuỗi JSON đã định dạng thụt lề 2 dấu cách (hoặc `null` khi rỗng).
  - **Trường `repeater`:** áp dụng đệ quy tới tối đa 2 tầng trên form chính và form `RelationManager`; lỗi trả `422` (`ValidationError`) với khoá đường dẫn chấm (ví dụ `items`, `items.2.title`, `items.2.options.0.label`) và câu báo theo `panel.locale`:
    1. *Hình dạng:* giá trị phải là mảng object hoặc `null` (`null` = mảng rỗng); khoá lạ (không phải trường con, `item_key`, `lock_field`) bị bỏ; kiểu từng ô phải khớp loại trường con (text/textarea/select/radio/date/datetime: chuỗi hoặc `null`; number/money: số hoặc `null`; toggle: bool hoặc `null`; tags/checkbox_list/multi_select: mảng chuỗi; repeater con: mảng object), sai kiểu → `422` tại đường dẫn ô đó.
    2. *Số phần tử:* vượt `max_items` (mặc định 200 khi không khai) hoặc dưới `min_items` → `422` tại khoá Repeater; `required` yêu cầu ít nhất 1 phần tử.
    3. *Khoá phần tử (`item_key`):* khi sửa, khoá trùng một phần tử đang lưu ở cùng tầng và cùng phần tử cha được nhận là phần tử cũ; khoá không khớp bị bỏ và thành phần tử mới; hai phần tử trùng khoá → `422` tại `items.{i}`; khi tạo mọi khoá đều bị bỏ; phần tử mới lưu không mang khoá (ứng dụng tự đặt, Tinoleaf không tự sinh).
    4. *Cờ khoá (`lock_field`, do máy chủ giữ; khai `lock_field` thì phải khai `item_key`, không thì máy chủ dừng lúc khởi động):* phần tử cũ lấy lại đúng giá trị đang lưu (thiếu = `false`), phần tử mới là `false`; giá trị client gửi luôn bị bỏ qua.
    5. *Chống xoá phần tử khoá:* khi sửa, mọi phần tử đang lưu có cờ khoá `true` (hoặc chứa phần tử con đang khoá) phải còn trong bản gửi lên ở cùng phần tử cha theo `item_key`; thiếu → `422` tại khoá Repeater.
    6. *Trường con bị khoá / ẩn:* đánh giá `visible_when` rồi `disabled_when` trên trạng thái của chính phần tử đó; trường ẩn bị bỏ khỏi phần tử; trường bị khoá giữ giá trị đang lưu (phần tử cũ) hoặc dùng `default`/bỏ (phần tử mới).
    7. *Kiểm trường con đang hiện:* kiểm `required` (khác `null`, chuỗi rỗng, mảng rỗng), `max_length` theo ký tự (text/textarea), tập lựa chọn tĩnh (select/radio/checkbox_list/multi_select), `min`/`max` (number/money), định dạng `date`/`datetime`, và đệ quy luật Repeater cho tầng con.
    8. *Đầu vào ứng dụng:* kết quả đã chuẩn hoá được đưa vào input trước khi ứng dụng chạy `validate()`.
- **`_reorder`** (`POST {path}/_records/{resource}/_reorder` cho bảng và `POST {path}/_relations/{resource}/{key}/{relation}/_reorder` cho quan hệ `has_many`), thân gửi `ReorderRequest` (`{"keys": [...]}`):
  - `404` khi resource/quan hệ không tồn tại, bảng không bật `reorderable`, hoặc quan hệ là `belongs_to_many`.
  - `403` khi thiếu quyền `view_any`, thiếu quyền `update` trên bất kỳ bản ghi nào trong phạm vi, hoặc (với quan hệ) thiếu quyền `view`/`update` trên bản ghi cha.
  - `422` khi `keys` rỗng, có khoá trùng, vượt quá 200 khoá, phạm vi (`query(user)` bỏ thùng rác, thêm điều kiện con của cha với quan hệ) có hơn 200 bản ghi, tập `keys` không khớp đúng toàn bộ bản ghi trong phạm vi, hoặc hook `before_reorder` trả lỗi kiểm dữ liệu.
  - Đạt: cập nhật cột thứ tự `1..n` theo đúng thứ tự `keys` trong một transaction và trả `204`. Khi không có tham số `sort`, `_rows` sắp mặc định theo cột thứ tự tăng dần rồi theo khoá.
- **`bulk_delete`**: `ids` trùng nhau tính một lần; có khoá nằm ngoài `query(user)` (hoặc sai dạng) → `404` cả lô, không xoá gì. Xoá trong một transaction: lỗi giữa chừng thì không xoá gì. Kiểm `delete` từng bản ghi, xoá được bao nhiêu báo bấy nhiêu trong `notification` (`warning` khi có bản ghi bị bỏ qua). Trên resource có `soft_deletes`, `DELETE {path}/_records/{resource}/{key}` và `bulk_delete` chỉ xoá mềm các bản ghi chưa xoá (`deleted_at IS NULL`; bản ghi đã trong thùng rác → `404` để không xoá mềm chồng lên nhau).
- **Xoá mềm (`restore`, `bulk_restore`, `force_delete`, `bulk_force_delete`)**, theo đúng thứ tự kiểm bảo mật: (1) đã đăng nhập (`401`) và qua `view_panel` + `login_guard` (`403`); (2) resource tồn tại, bật `soft_deletes` và bảng có khai báo action tương ứng (không thì `404`); (3) kiểm `can_view_any` (`403` nếu từ chối); (4) kiểm hình thức thân gửi (`key` cho thao tác một dòng, `ids` `1..=100` trùng gộp một cho hàng loạt; sai dạng khoá → `404`) và nạp bản ghi qua `query(user)`: ngoài phạm vi `query(user)` → `404`; cả bốn thao tác chỉ nạp bản ghi đang nằm trong thùng rác (`deleted_at IS NOT NULL`; bản ghi chưa xoá → `404`, cả lô khi là hàng loạt: muốn xoá vĩnh viễn thì phải chuyển vào thùng rác trước); (5) kiểm quyền riêng biệt (`can_restore` cho `restore`/`bulk_restore`, `can_force_delete` cho `force_delete`/`bulk_force_delete`, đều mặc định từ chối) **trước** khi thực hiện ghi (`403` thắng `422`; với lô hàng loạt kiểm từng bản ghi trong một transaction, bỏ qua hoặc báo `warning` khi có bản ghi bị từ chối quyền); (6) thực thi trong một transaction: `restore`/`bulk_restore` đặt `deleted_at = NULL`; `force_delete`/`bulk_force_delete` xoá cứng khỏi CSDL — nếu vướng ràng buộc khoá ngoại (`RESTRICT`) thì quay lui transaction và trả `409 Conflict` kèm thông báo rõ ràng.
- **`_action` custom** (`POST {path}/_action/{resource}/{action}` khi `{action}` không thuộc các action dựng sẵn `bulk_delete`, `restore`, `bulk_restore`, `force_delete`, `bulk_force_delete`), bắt buộc theo đúng thứ tự kiểm bảo mật: (1) đã đăng nhập (`401`) và qua `view_panel` + `login_guard` (`403`); (2) resource tồn tại và `{action}` có khai báo trên resource (không thì `404`); (3) kiểm `can_view_any` cho action dòng, hàng loạt và đầu bảng (`403` nếu từ chối); (4) nạp bản ghi qua `query(user)` (trên resource có `soft_deletes` chỉ nạp bản ghi chưa xoá: bản ghi trong thùng rác → `404`): với action 1 bản ghi đọc `key` đúng dạng (ngoài `query(user)` → `404`) và kiểm `action.can_run(user, record)` **trước** khi kiểm `reason`/`data` (`403` thắng `422`); với action hàng loạt đọc `ids` `1..=100` (trùng gộp một), có một khoá ngoài `query(user)` hoặc sai dạng → `404` cả lô, lọc từng bản ghi qua `action.can_run(user, record)` bên trong một transaction (nếu toàn bộ lô bị từ chối bởi `can_run` → thông báo `warning` đã bỏ qua hoặc `403` khi không có quyền cấp bảng); với action đầu trang không gắn bản ghi kiểm `action.can_run(user)` trước khi kiểm `reason`/`data`; (5) kiểm `reason` khi `confirm.kind = "reason"` (độ dài sau `trim()` trong `min_reason..=1000`, sai → `422` trên `reason`), kiểm `data` vào kiểu `Input` (`422` theo trường của hộp thoại) và kiểm `check_relations` cho mọi trường quan hệ trong hộp thoại; (6) sau khi handler ghi xong trên action 1 bản ghi, kiểm lại bản ghi còn trong `query(user)` (nhảy ra ngoài → quay lui transaction và trả `403`). Mọi yêu cầu đi qua middleware CSRF của framework và bước kiểm `GET _me` của renderer như mọi lệnh ghi khác. Về phản hồi `ActionResult`: `redirect` (đã có từ v1.0) chỉ nhận id trang trong panel (renderer đi theo `redirectHref`, không điều hướng URL ngoài); `fill_form` chỉ được máy chủ giữ lại cho action 1 bản ghi của resource (action đầu trang sửa/xem và action dòng) và máy chủ tự bỏ mọi khoá không thuộc form của resource, còn với action khác (hàng loạt, đầu bảng, widget) máy chủ bỏ hẳn `fill_form`. Renderer chỉ áp `fill_form` khi action chạy từ đầu trang sửa của chính bản ghi đó (thay trạng thái chưa lưu của các trường đó, đánh dấu form đã sửa, không tự lưu, hiện nút Hoàn tác một bước mất khi người dùng sửa tiếp hoặc lưu); ở nơi khác thì bỏ qua.
- **`_widgets/{id}`**: kiểm đã đăng nhập (`401`), `view_panel` + `login_guard` (`403`), tìm widget (`404`), kiểm `widget.can_view(user)` (và `view_any` của resource với `TableWidget`, `403` nếu từ chối) trước khi đọc query `?range=`. Với `ChartWidget`: tham số `range` (tuỳ chọn, định dạng `Slug`) phải khớp một `key` trong `widget.ranges` (khác hoặc gửi cho widget không khai báo `ranges` → `422`); mọi giá trị trong `series[i].values` phải hữu hạn và cùng độ dài `labels` (lỗi xử lý trả `500` cô lập của riêng widget đó).
- **`_relations`** (`/admin/_relations/{resource}/{key}/{relation}/...`), bắt buộc theo đúng thứ tự kiểm **"cha trước, con sau"**: (1) đã đăng nhập (`401`) và qua `view_panel` + `login_guard` (`403`); (2) tìm resource cha (`404` nếu không tồn tại), kiểm `ParentResource::can_view_any` (`403`); (3) nạp bản ghi cha qua `ParentResource::query(user)` (sai dạng khoá hoặc ngoài phạm vi → `404`) và kiểm `ParentResource::can_view(parent)` (`403`); (4) tìm `{relation}` khai báo trên resource cha (không có hoặc loại `has_many`/`belongs_to_many` không khớp thao tác → `404`) và kiểm `ChildResource::can_view_any` (`403`); (5) với mọi thao tác ghi hoặc mở danh sách đính kèm (`POST`/`PATCH`/`DELETE _records`, `_attach-options`, `_attach`, `_detach`), kiểm thêm `ParentResource::can_update(parent)` **trước** kiểm dữ liệu (`403` thắng `422`); (6) mọi truy vấn con bắt buộc lấy `ChildResource::query(user)` làm gốc giao với điều kiện quan hệ của bản ghi cha (bản ghi con không thuộc cha hoặc nằm ngoài `ChildResource::query(user)` → `404`, chống IDOR chéo cha-con). Với `has_many`: tạo bản ghi con kiểm thêm `ChildResource::can_create`, khoá ngoại cha do máy chủ gán cứng; sửa/xoá kiểm `ChildResource::can_update(child)` / `ChildResource::can_delete(child)` trước kiểm dữ liệu. Với `belongs_to_many`: `_attach-options` lọc qua `ChildResource::query(user)` và bỏ các dòng đã gắn; `_attach` nhận `AttachRequest` (`id`), từ chối nếu bản ghi đích ngoài `ChildResource::query(user)`; `_detach` nhận `DetachRequest` (`ids` `1..=100`, trùng gộp một) và chỉ gỡ liên kết trên bảng nối trong một transaction, không xoá bản ghi đích. Trên route của một bản ghi con (`_records/{child_key}`), máy chủ đặt tên tham số khoá con là `key` như route `_records` của chính resource con, để luật trùng của input sửa con (`unique(.., ignore = route("key"))`, Go `Ignore(key)`) bỏ qua chính bản ghi con đó.
- **`_export` và `_import`** (CSV):
  - `GET {path}/_export/{resource}`: kiểm `panel` (`401`/`403`) → tìm resource có bật xuất CSV (`404` nếu không) → kiểm `can_view_any` và `can_export(user)` (`403` trước đọc query) → giới hạn tốc độ (`429` + `Retry-After`) → kiểm query (dùng chung pipeline lọc/tìm/sắp xếp của `_rows` và `query(user)`; `ids[]` nếu truyền phải nằm trong `query(user)`) → stream `200 text/csv; charset=utf-8` (`Content-Disposition: attachment`) có 3 byte UTF-8 BOM (`EF BB BF`), tối đa `max_rows` dòng, và chống CSV Formula Injection (chuỗi bắt đầu bằng `=`, `+`, `-`, `@`, `\t`, `\r` khi không phải số thuần được tiền tố `'`).
  - `GET {path}/_import/{resource}/template`: kiểm `panel` (`401`/`403`) → resource bật nhập CSV (`404`) → kiểm `can_create` và `can_import(user)` (`403`) → trả `200 text/csv; charset=utf-8` gồm dòng tiêu đề có UTF-8 BOM.
  - `POST {path}/_import/{resource}`: gửi `multipart/form-data` với trường tệp `file` (qua bước kiểm `GET _me` và header `X-XSRF-TOKEN` như mọi lệnh ghi); kiểm `panel` (`401`/`403`) → resource bật nhập CSV (`404`) → kiểm `can_create` và `can_import(user)` **trước** đọc tệp (`403` thắng `413`/`422`) → giới hạn tốc độ (`429` + `Retry-After`) → vượt `max_kb` → `413` (`Error`) → lỗi cả tệp (thiếu tệp, tệp rỗng, không phải UTF-8 hợp lệ, sai dòng tiêu đề, vượt `max_rows`) → `422 ValidationError` với khoá `file` → đọc và kiểm từng dòng qua `CreateInput` + `check_relations` + `in_scope` trong **một transaction**: nếu có bất kỳ dòng nào lỗi, rollback toàn bộ (không ghi bản ghi nào) và trả `422 CsvImportFailed` (`message`, tối đa 50 `row_errors` đầu tiên kèm `line ≥ 2`, và `total_errors ≥ 1`); khi mọi dòng hợp lệ, commit và trả `200 CsvImportResult` (`imported ≥ 1`, `notification`, không có `row_errors`). Lỗi của một dòng nằm dưới tên cột (`name` của `CsvImportSpec.columns`); lỗi của cả dòng (bản ghi tạo ra nằm ngoài `query(user)`) nằm dưới khoá `_row`. Ô trống coi như không gửi trường đó; dòng mà mọi ô đều trống bị bỏ qua.
- **`_search`** (`GET {path}/_search?q=`): kiểm `panel` (`401`/`403`) → giới hạn tốc độ (`429` + `Retry-After`, 60 yêu cầu/phút/người dùng) → cắt khoảng trắng `q` (rỗng → `200 {"hits": []}`; dài hơn 100 ký tự Unicode → `422 ValidationError`). Chỉ truy vấn các resource có khai báo cột tìm toàn cục và người dùng thoả `can_view_any(user)`, đi qua `resource.query(user)`, tự lọc `deleted_at IS NULL` khi resource có `soft_deletes`, tìm không dấu và thoát ký tự `LIKE`, lấy tối đa `5` bản ghi mỗi resource và tổng tối đa `20` kết quả (`200 GlobalSearchResponse`). Mỗi `href` phải dẫn tới đích người dùng mở được (trang Xem nếu có infolist và `can_view`, trang Sửa nếu `can_update`, ngược lại trang Danh sách lọc sẵn `?q=`).
- **`_uploads` và `_files` (tải tệp và ảnh)**: mọi tệp lưu trên storage disk riêng tư ngoài webroot với tên ngẫu nhiên + đuôi suy từ magic bytes và luôn phục vụ cùng nguồn để giữ nguyên CSP `img-src 'self' data:`.
  - `POST {path}/_uploads/{resource}/{field}`: gửi `multipart/form-data` dưới khoá tệp `file` (qua kiểm `GET _me` và CSRF như mọi lệnh ghi); kiểm `panel` (`401`/`403`) → resource và trường `file_upload` tồn tại (`404`) → kiểm `can_create`, hoặc với `?record={key}` nạp bản ghi qua `query(user)` (ngoài phạm vi → `404`) rồi `can_update(record)`, **trước** đọc tệp (`403` thắng `413`/`415`/`422`) → giới hạn tốc độ (`429` + `Retry-After`) → vượt `max_kb` → `413` (`Error`) → đọc magic bytes kiểm MIME (chặn tuyệt đối `image/svg+xml`, `text/html`, script, tệp thực thi; chế độ `image` chỉ nhận 4 ảnh raster `jpeg/png/webp/gif` có kích thước ảnh hợp lệ) — sai loại tệp trả `415` (`Error`) hoặc `422 ValidationError` dưới khoá `file` → lưu vào vùng tạm `tinoleaf-staging/<id>` trên disk của trường (`id` ngẫu nhiên 32 ký tự chữ và số) kèm ghi chú phía máy chủ `tinoleaf-staging/<id>.json` `{panel, user, resource, field, mime, name, size, at}`, rồi trả `200 FileItem` (`value: "upload:<id>"`, `url: "{path}/_uploads/<id>"`; cả hai là chuỗi mờ với renderer). Khi chốt lưu ở `POST`/`PATCH _records`, mỗi giá trị của trường `file_upload` (chuỗi khi đơn, mảng khi `multiple`, `null` để bỏ) chỉ được là `"upload:<id>"` mà chính người dùng này gửi cho đúng panel/resource/field trong 2 giờ và loại vẫn nằm trong `accept`, hoặc một khoá đang có sẵn trên chính bản ghi đó; còn lại (đường dẫn tự bịa, khoá của bản ghi khác, mã của người khác, quá hạn) → `422` dưới khoá của trường. Tệp tạm được chép sang `{directory}/{40 ký tự ngẫu nhiên}.{đuôi}` trước khi ghi; ghi xong thì xoá tệp tạm và các tệp bản ghi không còn giữ, ghi hỏng thì xoá bản chép. Xoá vĩnh viễn bản ghi thì xoá tệp của nó sau khi giao dịch hoàn tất. Lệnh `tinoleaf:prune-uploads [--hours=6] [--disk=local]` xoá tệp tạm không bản ghi nào nhận (chạy hằng ngày, mỗi disk một lần).
  - `GET {path}/_uploads/{id}`: kiểm `panel`, đọc ghi chú tạm của `id` trên các disk của panel và đối chiếu đúng `panel.id`, `user.id`, chưa quá 2 giờ (sai, của người khác hoặc hết hạn → `404`), trả luồng byte kèm bộ header bảo mật cho tệp (§7).
  - `GET {path}/_files/{resource}/{key}/{field}`: kiểm `panel` → resource & trường `file_upload` (`404`) → `can_view_any` (`403`) → nạp bản ghi qua `query(user)` (ngoài phạm vi → `404`) → `can_view(record)` (`403`) → đọc tệp tương ứng (kèm `?index=` cho trường `multiple`, vượt phạm vi → `404`; khoá không có dạng `{directory}/{40 ký tự}.{đuôi đã biết}` mà Tinoleaf tự đặt → `404`, dù cột có giữ chuỗi đó), trả luồng byte kèm bộ header bảo mật cho tệp (§7).
- **`Page.panels` (nhiều panel trong một ứng dụng)**: không có endpoint mới; mỗi panel chạy độc lập dưới `{path}` riêng (không trùng `panel.id`, không trùng hoặc lồng phân đoạn đường dẫn, khoá `rate_limit` tách theo `panel.id`). `GET {path}/_schema` chỉ phát `Page.panels` (`PanelLink[]`, `minItems: 2`, đánh dấu `current: true` cho panel đang mở) khi người dùng hiện tại qua cổng truy cập của ít nhất 2 panel; panel người dùng không có quyền vào tuyệt đối không xuất hiện. Khi đổi panel, renderer điều hướng tải trang đầy đủ tới `PanelLink.path` để nạp `#tinoleaf` `data-boot` của panel đích.
- **`_notifications` (trung tâm thông báo)**: khi panel chưa bật `database_notifications`, cả ba endpoint trả `404` và `Page.notifications` bị bỏ khoá. Mọi truy vấn đọc và cập nhật đều gắn cứng `panel_id` của panel hiện tại và `user_id` của phiên xác thực; gọi `POST {path}/_notifications/{id}/read` với `id` không tồn tại hoặc thuộc người dùng/panel khác luôn trả `404` và không sửa dòng nào. `GET {path}/_notifications` hỗ trợ `unread_only=true|false` (mặc định 30 mục, tối đa 50 trong schema) và trả `200 NotificationsListResponse`; `POST …/{id}/read` và `POST …/read-all` đi qua CSRF và bước kiểm `GET _me`, trả `200 NotificationsUnreadCount`. `PanelNotificationItem.status` dùng cùng enum `success|warning|danger|info` với `Notification`; `href` (nếu có) chỉ chấp nhận đường dẫn nội bộ bắt đầu bằng `/` (không `//`, không ngoài miền).
- **Ghi**: luôn qua thao tác ghi từng bản ghi của ORM (giữ hook, sự kiện, timestamp), không ghi mức truy vấn.

## 5. Tham số của `_rows`, `_options`, `_widgets`, `_export`, `_search`, `_files` và `_notifications`

| Tham số | Luật | Sai |
|---|---|---|
| `page` | số nguyên ≥ 1, mặc định 1 | framework xử lý như của nó |
| `per_page` | 10, 25, 50, 100; giá trị khác → `per_page` của bảng (mặc định 25) | — |
| `sort` | tên một cột có `sortable` | `422` |
| `dir` | `asc` hoặc `desc`, mặc định `asc` | `422` |
| không có `sort` | bảng có `reorderable` thì cột thứ tự tăng dần rồi khoá; không thì `table.default_sort`, không có thì khoá giảm dần | — |
| `q` | cắt khoảng trắng; rỗng = không tìm; ≤ 100 ký tự Unicode | `422` khi dài hơn |
| `filter[<name>]` | `<name>` là một bộ lọc đã khai; `select`: một giá trị; `ternary`: `true` hoặc `false`; `filter[<name>]=` rỗng nghĩa là không lọc theo `<name>` (cả `select` và `ternary`), không phải `422` | `422` |
| `trashed` (`_rows`) | trên resource có `soft_deletes`: rỗng hoặc `without` = mặc định ẩn bản ghi đã xoá mềm (`deleted_at IS NULL`); `with` = cả chưa xoá và thùng rác; `only` = chỉ bản ghi trong thùng rác (`deleted_at IS NOT NULL`). Gửi `with`/`only` trên resource không bật `soft_deletes` hoặc giá trị khác → lỗi | `422` |
| `record` (`_options`) | khoá bản ghi đang sửa hoặc đang chạy action | `404` ngoài phạm vi |
| `action` (`_options`) | tên custom action chứa trường quan hệ | `404` khi không tồn tại |
| `range` (`_widgets`) | khoá `Slug` nằm trong `widget.ranges` của `ChartWidget`; bỏ qua để dùng `default_range` | `422` khi lạ hoặc widget không khai `ranges` |
| `ids[]` (`_export`) | danh sách khoá đang chọn (1–100 khoá) để xuất thay vì toàn bộ tập lọc; mọi khoá phải nằm trong `query(user)` | `404` ngoài phạm vi; `422` khi sai dạng/vượt giới hạn |
| `q` (`_search`, `_attach-options`) | cắt khoảng trắng; rỗng → `{"hits":[]}` (`_search`) hoặc 50 dòng đầu chưa gắn (`_attach-options`); ≤ 100 ký tự Unicode | `422` khi dài hơn |
| `index` (`_files`) | số nguyên ≥ 0 chỉ vị trí tệp của trường `file_upload` có `multiple` (mặc định `0`) | `404` khi vượt phạm vi; `422` khi sai dạng |
| `unread_only` (`_notifications`) | `true` hoặc `false` (mặc định `false`); `true` chỉ lấy thông báo chưa đọc | `422` khi giá trị khác |

Tìm kiếm: so khớp "chứa" trên mọi cột `searchable` (nối OR), **không phân biệt dấu tiếng Việt (NFC, NFD, `đ`/`Đ` → `d`) và hoa thường** đồng nhất trên SQLite, PostgreSQL và MySQL / MariaDB: chuẩn hoá cả hai phía bằng cùng bảng gấp (134 nguyên âm có dấu + `đ`/`Đ` và 8 dấu tổ hợp `U+0300..U+0323`, chữ thường) và thoát `%`, `_`, `\` của LIKE để các ký tự đại diện luôn khớp đúng chính nó (áp dụng cho `_rows`, `_options`, `_relations`, `_export` và `_search`). `_options` tìm trên cột tiêu đề của resource đích, trả 50 lựa chọn đầu.

Phân trang: hình JSON phân trang của framework (Rust và Go cùng 13 khoá). Hợp đồng chỉ bắt buộc `current_page`, `data`, `from`, `to`, `last_page`, `per_page`, `total`; các khoá URL và `links` tuỳ chọn, renderer không dùng.

## 6. Mã trạng thái và cách renderer xử lý

| Mã | Thân | Renderer |
|---|---|---|
| `200`, `201` | theo bảng §4 | — |
| `204` | trống | — |
| `401` | `Error` | sang `{path}/login`, nhớ trang đang mở để quay lại; form còn chữ chưa lưu thì giữ trang (xem dưới) |
| `403` | `Error` (+ `X-CSRF-Error` khi sai CSRF, §3) | trang hoặc thông báo "không có quyền" |
| `404` | `Error` | trang "không tìm thấy" |
| `409` | `Error` | thông báo xung đột (ví dụ vướng khoá ngoại khi xoá cứng) |
| `413` | `Error` | tệp tải lên vượt quá `max_kb` cho phép (ví dụ `_import`, `_uploads`) |
| `415` | `Error` | loại tệp / MIME theo magic bytes không được phép (ví dụ `_uploads`) |
| `422` | `ValidationError` hoặc `CsvImportFailed` | hiện lỗi theo từng trường (`errors`, gồm cả khoá `file` cho lỗi tệp `_import`/`_uploads`) hoặc bảng lỗi theo dòng (`row_errors` của `CsvImportFailed`); không hiện `message` tổng của `ValidationError` |
| `429` | `Error`, header `Retry-After` (giây) | "thử lại sau N giây" |
| `500` | `Error` (không lộ SQL hay chi tiết) | thông báo lỗi chung, nút thử lại; widget lỗi không làm hỏng widget khác |

Hai việc renderer làm thêm (14/12/2026, tds-04 P8), máy chủ không đổi:
- **Kiểm người dùng trước khi ghi.** Trước mỗi `POST`, `PATCH`, `DELETE` (trừ `_login`, `_logout`), renderer gọi `GET {path}/_me`; người dùng khác người lúc mở trang (tab khác đã đăng xuất rồi đăng nhập người khác) thì tải lại trang, không ghi. Lý do: middleware CSRF của framework cho qua `Sec-Fetch-Site: same-origin` mà không kiểm token (§3), nên token cũ của tab không chặn được lệnh ghi dưới tên người mới.
- **`401` khi form còn chữ chưa lưu**: giữ trang và chữ, báo phiên đăng nhập đã hết, mở trang đăng nhập ở tab mới; đăng nhập lại rồi bấm lưu (vẫn qua bước kiểm người dùng ở trên). Không còn chữ chưa lưu thì sang trang đăng nhập như bảng trên.
- `PATCH` chỉ gửi các trường đã đổi (trường vắng là giữ nguyên, §4).

Renderer **không** hiện nguyên văn `message` của `401`, `403`, `404`, `429`, `500` và `message` tổng của `422`: framework viết tiếng Anh; renderer dùng chữ của chính nó theo ngôn ngữ đang chọn. Chữ trong `errors` của `422` thì hiện (máy chủ Tinoleaf viết theo `panel.locale`).

## 7. Header bảo mật

Trên **mọi** phản hồi có đường dẫn dưới `{path}`, kể cả lỗi của framework (`401`, `403` CSRF, `404`, `405`, `422`, `429`): middleware đặt **trước** middleware CSRF trong nhóm `web` (Rust: `middleware().web(prepend)`; Go: `m.Web.Prepend`), và thêm một lần ở middleware toàn cục (Rust: `middleware().prepend`), vì `405` do router trả trước khi nhóm nào chạy; lọc theo `{path}`. Bản Go kiểm `405` theo cùng cách.

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Cache-Control: no-store          (phản hồi JSON)
```

Riêng phản hồi phục vụ luồng tệp (`GET {path}/_uploads/{id}` và `GET {path}/_files/{resource}/{key}/{field}`), máy chủ bắt buộc đính kèm bộ header cô lập:

```
X-Content-Type-Options: nosniff
Content-Security-Policy: sandbox; default-src 'none'
Cache-Control: no-store
Content-Disposition: inline; filename="<ascii-safe>"                                 (chỉ cho 4 ảnh raster: image/jpeg, image/png, image/webp, image/gif)
Content-Disposition: attachment; filename="<ascii-safe>"; filename*=UTF-8''<encoded> (mọi loại tệp còn lại)
```

## 8. Khác biệt framework đã chốt cách làm chung

| Điểm | Laravel for Rust 0.3 | Laravel Go 0.3 | Hợp đồng |
|---|---|---|---|
| CSRF | `PreventRequestForgery`, cookie `XSRF-TOKEN` không mã hoá | `ValidateCSRFToken`, cookie `XSRF-TOKEN` mã hoá bởi `EncryptCookies` | renderer chép nguyên cookie sang `X-XSRF-TOKEN`; `403` + `X-CSRF-Error: token-mismatch` ở cả hai |
| Phân trang | `paginate(n)`, 13 khoá | `Paginate(r, r.Page(n))`, cùng 13 khoá | bắt buộc 7 khoá (§5) để không khoá chặt vào một framework |
| JSON qua Inertia của app | JSON thường đi qua middleware Inertia không đổi (spike S6) | bỏ hẳn bằng `.Without(inertia.Middleware{})` + `.JSON()` | renderer luôn gửi `Accept: application/json`; lỗi luôn là JSON |
| Đăng nhập | `Auth::validate` → `view_panel` → `login` | `auth.Validate` → `Access` → `auth.Login` | thứ tự và một lỗi `422` chung (§4) |
| Bộ đếm thử | `laravel::rate_limit` trên cache của app | `go.laravel.com/rate` trên cache của app | `429` + `Retry-After` |
| Tìm không dấu đa CSDL | SQLite `replace()` lồng; PostgreSQL `translate(lower(cast(... as text)), ...)`; MySQL/MariaDB `replace()` lồng quanh `lower(cast(... as char))` | SQLite hàm Go tự đăng ký (`sqlitefold`) hoặc `replace()` lồng; PostgreSQL `translate(...)`; MySQL/MariaDB `replace()` lồng + `escape '\\'` | cùng ngữ nghĩa §5 |
| Thông báo kiểm dữ liệu | tiếng Anh, đổi từng quy tắc bằng `.message()` | tiếng Anh, đổi bằng `.Message()` | lệnh sinh mã viết sẵn chữ tiếng Việt |
| Khoá bản ghi | `u64` | `int64`, UUID, ULID | luôn chuỗi |
