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
| Giá trị trường form | `FieldValue`: `Scalar` hoặc mảng chuỗi (`string[]`, tối đa 100 phần tử) cho các trường chọn nhiều / thẻ |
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

- Mọi lệnh gọi API: `fetch` với `credentials: "same-origin"`, `Accept: application/json`; có thân thì `Content-Type: application/json`.
- `POST`, `PATCH`, `DELETE`: thêm `X-XSRF-TOKEN: decodeURIComponent(<cookie XSRF-TOKEN>)` khi có cookie đó. Renderer chỉ chép lại giá trị cookie, không giải mã (Go mã hoá cookie này, Rust không; cả hai tự kiểm).
- Máy chủ (middleware CSRF của framework, giữ nguyên): cho qua khi `Sec-Fetch-Site: same-origin`; nếu không thì kiểm `_token`, `X-CSRF-TOKEN` hoặc `X-XSRF-TOKEN`. Sai → `403`, header `X-CSRF-Error: token-mismatch`, thân `Error`. Hai framework giống hệt nhau.
- Renderer gặp `403` có `X-CSRF-Error: token-mismatch`: gọi `GET {path}/_me` (làm mới cookie), thử lại **một** lần; vẫn sai thì báo lỗi.

## 4. Endpoint

Quyền: **khách** = không cần đăng nhập; **panel** = đã đăng nhập (không thì `401`) và qua `view_panel` **và** `login_guard` của panel ở mọi request (không thì `403`; khoá tài khoản là chặn luôn phiên và cookie ghi nhớ đang có); **policy** = thêm quyền của resource (`view_any`, `view`, `create`, `update`, `delete`, và khi bật `soft_deletes`: `restore`, `force_delete`), mặc định từ chối. Bản ghi luôn lấy qua `query(user)` của resource: ngoài phạm vi người dùng thì `404` như không tồn tại. Trên resource có `soft_deletes`, mọi đường đọc mặc định (`_rows` không truyền `trashed`, `_options`, `related_titles`, `TableWidget`) đều tự lọc `deleted_at IS NULL`; xoá, xoá hàng loạt và custom action chỉ nhận bản ghi chưa xoá, bốn thao tác thùng rác chỉ nhận bản ghi trong thùng rác; trang sửa, trang xem, `GET`/`PATCH _records` vẫn mở được bản ghi trong thùng rác (kèm cờ `trashed`). **Quyền kiểm trước dữ liệu**: người không có quyền nhận `403`, không bao giờ thấy `422`.

| Method + URI | Quyền | Thân gửi | Thành công | Lỗi |
|---|---|---|---|---|
| `POST {path}/_login` | khách | `LoginRequest` | `204` | `422`, `429` |
| `POST {path}/_logout` | khách | — | `204` | — |
| `GET {path}/_me` | panel | — | `200 Me` | `401`, `403` |
| `GET {path}/_schema?page=` | panel; trang theo policy | — | `200 Page` | `401`, `403`, `404` |
| `GET {path}/_rows/{resource}` | panel + `view_any` | query §5 | `200 Rows` | `401`, `403`, `404`, `422` |
| `GET {path}/_infolist/{resource}/{key}` | panel + `view_any` + `view(record)` | — | `200 InfolistRecord` | `401`, `403`, `404` |
| `GET {path}/_records/{resource}/{key}` | panel + `view_any` + `view(record)` | — | `200 Record` | `401`, `403`, `404` |
| `POST {path}/_records/{resource}` | panel + `create` | `RecordInput` | `201 Saved` | `401`, `403`, `404`, `422` |
| `PATCH {path}/_records/{resource}/{key}` | panel + `update(record)` | `RecordInput` (trường vắng = giữ nguyên) | `200 Saved` | `401`, `403`, `404`, `422` |
| `DELETE {path}/_records/{resource}/{key}` | panel + `delete(record)` | — | `204` | `401`, `403`, `404` |
| `POST {path}/_action/{resource}/bulk_delete` | panel + `view_any`; `delete` từng bản ghi | `BulkActionRequest` (1–100 khoá) | `200 ActionResult` | `401`, `403`, `404`, `422` |
| `POST {path}/_action/{resource}/restore` | panel + `view_any` + `restore(record)` | `ActionRequest` (`{"key": "<key>"}`) | `200 ActionResult` | `401`, `403`, `404`, `422` |
| `POST {path}/_action/{resource}/bulk_restore` | panel + `view_any`; `restore` từng bản ghi | `BulkActionRequest` (1–100 khoá) | `200 ActionResult` | `401`, `403`, `404`, `422` |
| `POST {path}/_action/{resource}/force_delete` | panel + `view_any` + `force_delete(record)` | `ActionRequest` (`{"key": "<key>"}`) | `200 ActionResult` | `401`, `403`, `404`, `409`, `422` |
| `POST {path}/_action/{resource}/bulk_force_delete` | panel + `view_any`; `force_delete` từng bản ghi | `BulkActionRequest` (1–100 khoá) | `200 ActionResult` | `401`, `403`, `404`, `409`, `422` |
| `POST {path}/_action/{resource}/{action}` | panel + `view_any` (khi gắn bảng/bản ghi) + `can_run` của action | `ActionRequest` | `200 ActionResult` | `401`, `403`, `404`, `422` |
| `GET {path}/_options/{resource}/{field}?q=&record=&action=` | panel + (trường form quan hệ: `create`, có `record` thì `update` bản ghi đó; trường trong hộp thoại action khi có `action`: `can_run` của action; bộ lọc quan hệ của bảng: `view_any`) + `view_any` của resource đích | — | `200 Options` (≤ 50) | `401`, `403`, `404`, `422` |
| `GET {path}/_widgets/{id}?range=` | panel + quyền của widget (bảng: thêm `view_any` của resource) | query §5 (`range` cho `ChartWidget`) | `200 StatsData`, `200 TableWidgetData` hoặc `200 ChartWidgetData` | `401`, `403`, `404`, `422`, `500` |

Chi tiết:

- **`_login`**, đúng thứ tự: (1) cắt khoảng trắng hai đầu email; tra người dùng bằng email đó như gõ (bảng người dùng của app quyết định so hoa thường), còn khoá bộ đếm theo tài khoản dùng email chữ thường; (2) giới hạn thử theo IP 20 lần / 15 phút (IP theo cấu hình proxy tin cậy của app; IPv6 tính theo dải `/64`), theo tài khoản **và** IP cùng lúc 5 lần / 15 phút (như starter kit của Laravel: người ở nơi khác chỉ biết email không khoá được chủ tài khoản), **và** theo tài khoản trên mọi IP 50 lần / 60 phút: **lấy lượt trước** khi kiểm mật khẩu, bằng phép nguyên tử của bộ đếm (Rust `rate_limit::attempt`), để các request song song không cùng lọt qua; hết lượt → `429` + `Retry-After`, không kiểm mật khẩu; (3) kiểm mật khẩu **không** giữ phiên (Rust `Auth::validate`, Go `auth.Validate`); (4) `view_panel` **và** `login_guard`; (5) sai ở (3) hay (4): lượt đã lấy được giữ (tính một lần sai), không giữ phiên, không đặt cookie ghi nhớ, trả **cùng một** `422` (`fixtures/validation-error.login.json`, chữ theo `panel.locale`) cho mọi nguyên nhân; (6) đạt: đổi id phiên, cookie ghi nhớ chỉ khi `remember: true`, xoá hai bộ đếm có tài khoản, `204` (lượt theo IP vẫn tính). Bộ đếm nằm ở cache store mặc định: store không giữ gì (`discard`) → app không khởi động; store chỉ trong tiến trình (`memory`) → cảnh báo lúc khởi động. Renderer sau đó gọi `_me`.
- **`_logout`**: đăng xuất, huỷ phiên, đổi token CSRF; luôn `204`.
- **`_schema`**: `page.kind = list` có `table` (`header_actions` chỉ gồm các header action mà `can_run(user)` cho phép; khi bật xoá mềm phát `soft_deletes: true`); `create`, `edit` có `form` (dùng tab thì phát `sections: []` + `tabs`; section dùng `Fieldset` thì phát `fields: []` + `items`, không dùng thì bỏ `items`); `view` (`page={resource}/{key}` khi `key != "create"` và không bắt đầu bằng `_`) có `infolist` (resource không khai báo `infolist` → `404`); `dashboard` có `widgets` (bỏ khoá khi không còn widget nào người dùng được xem). Trang `edit` và `view` nạp bản ghi qua `query(user)` (không có → `404`; khi bản ghi đang trong thùng rác đặt `page.trashed: true`), kiểm `view_any` + `view`, và chỉ phát `actions` gồm các custom action đầu trang mà `can_run(user, record)` cho phép. `navigation` chỉ có mục người dùng mở được; `badge` tính mỗi lần gọi. `page.can` ẩn nút, máy chủ vẫn từ chối ở endpoint ghi. Trang danh sách: `can.create` là quyền tạo; `can.update`, `can.delete` chỉ cho biết bảng có action sửa, xoá (hoặc xoá hàng loạt); quyền của từng dòng ở `_can` (`_can.view` chỉ phát khi bảng có `ViewAction`; `_can.restore`, `_can.force_delete`, `_can.trashed` chỉ phát khi `true`; `_can.actions` chỉ phát khi bảng có custom row action; dòng đang trong thùng rác có `_can.delete = false` và mọi `_can.actions` là `false`).
- **`_rows`**: mỗi dòng chỉ có `_key`, `_can` và các khoá cột đã khai (kể cả khoá `description` của cột `text`); không lộ cột khác.
- **`_infolist` GET**: tách riêng khỏi `_records` để chỉ chiếu đúng các mục đã khai báo trong `Infolist` (không lộ trường chỉ có ở form); nếu resource không khai báo `infolist` → `404`. Tiêu đề quan hệ `belongs_to` điền sẵn dưới khoá phẳng có dấu chấm (`"customer.name": "Lan Nguyễn"`) qua `related_titles`, tôn trọng `can_view_any` và `query(user)` của resource đích như `_rows`. Khoá trong URL phải đúng dạng chuỗi của khoá, sai dạng hoặc ngoài `query(user)` → `404`.
- **`_records` GET**: `data` chỉ có trường của form (`FieldValue`: `Scalar` hoặc mảng chuỗi ≤ 100 phần tử); `labels` cho trường `select` không có `options` tĩnh; `multi_labels` ánh xạ `field -> { value: label }` cho trường `multi_select` không có `options` tĩnh.
- **`_options`**: `{field}` là tên một trường `select`/`multi_select` có quan hệ của form, một trường quan hệ trong hộp thoại của custom action (khi truyền `?action=<name>`), hoặc một bộ lọc `select` có quan hệ của bảng (renderer gọi cho bộ lọc không có `options` tĩnh); tên khác → `404`. Có `record` thì chỉ xét trường của form hoặc hộp thoại action 1 bản ghi. Lựa chọn lấy qua `query(user)` của resource đích, sắp theo cột tiêu đề.
- **`_records` GET** và trang `edit` / `view`: khoá trong URL phải đúng dạng chuỗi của khoá (`12`, không `012` hay `12.0`), sai dạng → `404`. Trường `select` trả giá trị dạng chuỗi (như `Choice.value`). Tiêu đề trang `edit` / `view`: giá trị cột đầu của bảng khi đó là cột `text` của model, không thì nhãn resource kèm khoá.
- **`bulk_delete`**: `ids` trùng nhau tính một lần; có khoá nằm ngoài `query(user)` (hoặc sai dạng) → `404` cả lô, không xoá gì. Xoá trong một transaction: lỗi giữa chừng thì không xoá gì. Kiểm `delete` từng bản ghi, xoá được bao nhiêu báo bấy nhiêu trong `notification` (`warning` khi có bản ghi bị bỏ qua). Trên resource có `soft_deletes`, `DELETE {path}/_records/{resource}/{key}` và `bulk_delete` chỉ xoá mềm các bản ghi chưa xoá (`deleted_at IS NULL`; bản ghi đã trong thùng rác → `404` để không xoá mềm chồng lên nhau).
- **Xoá mềm (`restore`, `bulk_restore`, `force_delete`, `bulk_force_delete`)**, theo đúng thứ tự kiểm bảo mật: (1) đã đăng nhập (`401`) và qua `view_panel` + `login_guard` (`403`); (2) resource tồn tại, bật `soft_deletes` và bảng có khai báo action tương ứng (không thì `404`); (3) kiểm `can_view_any` (`403` nếu từ chối); (4) kiểm hình thức thân gửi (`key` cho thao tác một dòng, `ids` `1..=100` trùng gộp một cho hàng loạt; sai dạng khoá → `404`) và nạp bản ghi qua `query(user)`: ngoài phạm vi `query(user)` → `404`; cả bốn thao tác chỉ nạp bản ghi đang nằm trong thùng rác (`deleted_at IS NOT NULL`; bản ghi chưa xoá → `404`, cả lô khi là hàng loạt: muốn xoá vĩnh viễn thì phải chuyển vào thùng rác trước); (5) kiểm quyền riêng biệt (`can_restore` cho `restore`/`bulk_restore`, `can_force_delete` cho `force_delete`/`bulk_force_delete`, đều mặc định từ chối) **trước** khi thực hiện ghi (`403` thắng `422`; với lô hàng loạt kiểm từng bản ghi trong một transaction, bỏ qua hoặc báo `warning` khi có bản ghi bị từ chối quyền); (6) thực thi trong một transaction: `restore`/`bulk_restore` đặt `deleted_at = NULL`; `force_delete`/`bulk_force_delete` xoá cứng khỏi CSDL — nếu vướng ràng buộc khoá ngoại (`RESTRICT`) thì quay lui transaction và trả `409 Conflict` kèm thông báo rõ ràng.
- **`_action` custom** (`POST {path}/_action/{resource}/{action}` khi `{action}` không thuộc các action dựng sẵn `bulk_delete`, `restore`, `bulk_restore`, `force_delete`, `bulk_force_delete`), bắt buộc theo đúng thứ tự kiểm bảo mật: (1) đã đăng nhập (`401`) và qua `view_panel` + `login_guard` (`403`); (2) resource tồn tại và `{action}` có khai báo trên resource (không thì `404`); (3) kiểm `can_view_any` cho action dòng, hàng loạt và đầu bảng (`403` nếu từ chối); (4) nạp bản ghi qua `query(user)` (trên resource có `soft_deletes` chỉ nạp bản ghi chưa xoá: bản ghi trong thùng rác → `404`): với action 1 bản ghi đọc `key` đúng dạng (ngoài `query(user)` → `404`) và kiểm `action.can_run(user, record)` **trước** khi kiểm `reason`/`data` (`403` thắng `422`); với action hàng loạt đọc `ids` `1..=100` (trùng gộp một), có một khoá ngoài `query(user)` hoặc sai dạng → `404` cả lô, lọc từng bản ghi qua `action.can_run(user, record)` bên trong một transaction (nếu toàn bộ lô bị từ chối bởi `can_run` → thông báo `warning` đã bỏ qua hoặc `403` khi không có quyền cấp bảng); với action đầu trang không gắn bản ghi kiểm `action.can_run(user)` trước khi kiểm `reason`/`data`; (5) kiểm `reason` khi `confirm.kind = "reason"` (độ dài sau `trim()` trong `min_reason..=1000`, sai → `422` trên `reason`), kiểm `data` vào kiểu `Input` (`422` theo trường của hộp thoại) và kiểm `check_relations` cho mọi trường quan hệ trong hộp thoại; (6) sau khi handler ghi xong trên action 1 bản ghi, kiểm lại bản ghi còn trong `query(user)` (nhảy ra ngoài → quay lui transaction và trả `403`). Mọi yêu cầu đi qua middleware CSRF của framework và bước kiểm `GET _me` của renderer như mọi lệnh ghi khác.
- **`_widgets/{id}`**: kiểm đã đăng nhập (`401`), `view_panel` + `login_guard` (`403`), tìm widget (`404`), kiểm `widget.can_view(user)` (và `view_any` của resource với `TableWidget`, `403` nếu từ chối) trước khi đọc query `?range=`. Với `ChartWidget`: tham số `range` (tuỳ chọn, định dạng `Slug`) phải khớp một `key` trong `widget.ranges` (khác hoặc gửi cho widget không khai báo `ranges` → `422`); mọi giá trị trong `series[i].values` phải hữu hạn và cùng độ dài `labels` (lỗi xử lý trả `500` cô lập của riêng widget đó).
- **Ghi**: luôn qua thao tác ghi từng bản ghi của ORM (giữ hook, sự kiện, timestamp), không ghi mức truy vấn.

## 5. Tham số của `_rows`, `_options` và `_widgets`

| Tham số | Luật | Sai |
|---|---|---|
| `page` | số nguyên ≥ 1, mặc định 1 | framework xử lý như của nó |
| `per_page` | 10, 25, 50, 100; giá trị khác → `per_page` của bảng (mặc định 25) | — |
| `sort` | tên một cột có `sortable` | `422` |
| `dir` | `asc` hoặc `desc`, mặc định `asc` | `422` |
| không có `sort` | `table.default_sort`, không có thì khoá giảm dần | — |
| `q` | cắt khoảng trắng; rỗng = không tìm; ≤ 100 ký tự Unicode | `422` khi dài hơn |
| `filter[<name>]` | `<name>` là một bộ lọc đã khai; `select`: một giá trị; `ternary`: `true` hoặc `false`; rỗng = bỏ qua | `422` |
| `trashed` (`_rows`) | trên resource có `soft_deletes`: rỗng hoặc `without` = mặc định ẩn bản ghi đã xoá mềm (`deleted_at IS NULL`); `with` = cả chưa xoá và thùng rác; `only` = chỉ bản ghi trong thùng rác (`deleted_at IS NOT NULL`). Gửi `with`/`only` trên resource không bật `soft_deletes` hoặc giá trị khác → lỗi | `422` |
| `record` (`_options`) | khoá bản ghi đang sửa hoặc đang chạy action | `404` ngoài phạm vi |
| `action` (`_options`) | tên custom action chứa trường quan hệ | `404` khi không tồn tại |
| `range` (`_widgets`) | khoá `Slug` nằm trong `widget.ranges` của `ChartWidget`; bỏ qua để dùng `default_range` | `422` khi lạ hoặc widget không khai `ranges` |

Tìm kiếm: so khớp "chứa" trên mọi cột `searchable` (nối OR), **không phân biệt dấu và hoa thường**: chuẩn hoá cả hai phía (Unicode NFD, bỏ dấu, `đ`/`Đ` → `d`, chữ thường) và thoát `%`, `_`, `\` của LIKE. 0.1.0: đủ trên SQLite; driver khác so khớp không bỏ dấu và ghi cảnh báo lúc khởi động. `_options` tìm trên cột tiêu đề của resource đích, trả 50 lựa chọn đầu.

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
| `422` | `ValidationError` | hiện lỗi theo từng trường (`errors`); không hiện `message` tổng |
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

## 8. Khác biệt framework đã chốt cách làm chung

| Điểm | Laravel for Rust 0.3 | Laravel Go 0.3 | Hợp đồng |
|---|---|---|---|
| CSRF | `PreventRequestForgery`, cookie `XSRF-TOKEN` không mã hoá | `ValidateCSRFToken`, cookie `XSRF-TOKEN` mã hoá bởi `EncryptCookies` | renderer chép nguyên cookie sang `X-XSRF-TOKEN`; `403` + `X-CSRF-Error: token-mismatch` ở cả hai |
| Phân trang | `paginate(n)`, 13 khoá | `Paginate(r, r.Page(n))`, cùng 13 khoá | bắt buộc 7 khoá (§5) để không khoá chặt vào một framework |
| JSON qua Inertia của app | JSON thường đi qua middleware Inertia không đổi (spike S6) | bỏ hẳn bằng `.Without(inertia.Middleware{})` + `.JSON()` | renderer luôn gửi `Accept: application/json`; lỗi luôn là JSON |
| Đăng nhập | `Auth::validate` → `view_panel` → `login` | `auth.Validate` → `Access` → `auth.Login` | thứ tự và một lỗi `422` chung (§4) |
| Bộ đếm thử | `laravel::rate_limit` trên cache của app | `go.laravel.com/rate` trên cache của app | `429` + `Retry-After` |
| Tìm không dấu SQLite | `replace()` lồng (không đăng ký được hàm SQLite) | hàm Go tự đăng ký hoặc `replace()` lồng | cùng ngữ nghĩa §5 |
| Thông báo kiểm dữ liệu | tiếng Anh, đổi từng quy tắc bằng `.message()` | tiếng Anh, đổi bằng `.Message()` | lệnh sinh mã viết sẵn chữ tiếng Việt |
| Khoá bản ghi | `u64` | `int64`, UUID, ULID | luôn chuỗi |
