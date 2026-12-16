# Schema v1 · nhật ký thay đổi

## Luật (từ khi chốt, 14/12/2026)
- v1 chỉ được **thêm**: trường tuỳ chọn mới, loại nút mới (giá trị `type` mới), `$defs` mới, giá trị enum mới ở chỗ renderer đã bỏ qua giá trị lạ. Renderer v1 bỏ qua trường lạ và nút có `type` lạ.
- **Không** đổi tên, đổi kiểu, bỏ trường, biến trường tuỳ chọn thành bắt buộc, hay đổi nghĩa của giá trị có sẵn. Việc đó là v2, ngoài MVP 0.1.0.
- Mỗi lần thêm: sửa `tinoleaf.schema.json` + kiểu Rust ở `crates/tinoleaf/src/schema/` + fixture (`page.all-kinds.json` phải dùng mọi loại nút), chạy `pnpm schema:types`, ghi một mục dưới đây (ngày, thêm gì, vì sao), báo renderer (tds-04) và bản Go.
- Máy chủ của mọi ngôn ngữ phát cùng JSON; xem `http-contract.md`.

## 1.6 · 17/12/2026 · hồ sơ, xác thực hai bước, phiên đăng nhập, khu nhân viên
Chỉ thêm, tương thích ngược 100% với `1.0` → `1.5`:
- **Khu nhân viên:** thêm `$defs` `PanelArea` (`customer` | `staff`); mở rộng `PanelInfo` thêm `area?`, `environment_label?` (1–40 ký tự, nhãn môi trường trên thanh trên), `has_profile?` (bật liên kết Hồ sơ trong menu tài khoản); `Me` thêm `roles?` (chuỗi hiển thị).
- **Trang hồ sơ:** thêm `PageMeta.kind = "profile"` và `Page.profile?: ProfileCapabilities` (`change_password`, `password_min_length` `8..=128`, `two_factor`, `two_factor_enabled`, `recovery_codes_left` khi đang bật, `sessions`); `$defs` `PasswordChangeRequest`, `CurrentPasswordRequest`.
- **Xác thực hai bước:** thêm `$defs` `LoginChallengeResponse` (`{ two_factor_required: true }`, thân `200` của `_login` khi cần mã), `TwoFactorLoginRequest` (`code`), `TwoFactorSetupResponse` (`qr_svg_data_url` dạng `data:image/svg+xml;base64,`, `secret` chia nhóm), `TwoFactorConfirmRequest`, `RecoveryCodesResponse` (`recovery_codes` đúng 8 mã).
- **Phiên đăng nhập:** thêm `$defs` `SessionItem` (`id` là mã băm, không phải id phiên; `device`, `ip`, `last_active_at`, `current`), `SessionsResponse`.
- Route `_login/2fa`, `_profile/*` và thứ tự kiểm ghi ở `http-contract.md` §4.
- **Fixture:** thêm `page.profile.json`, `boot.staff.json`, `me.staff.json`, `login-challenge-response.2fa.json`, `two-factor-setup-response.json`, `recovery-codes-response.json`, `sessions-response.json`.

## 1.5 · 16/12/2026 · tải tệp & ảnh, nhiều panel, trung tâm thông báo
Chỉ thêm, tương thích ngược 100% với `1.0` / `1.1` / `1.2` / `1.3` / `1.4`:
- **Tải tệp và ảnh:** thêm `$defs` `FileUploadField` (nhánh `type: "file_upload"` trong `Field`; giữ đủ các trường chung của mọi field trong schema gồm `required`, `disabled`, `hint`, `placeholder`, `span`, `default`, kèm `image?`, `multiple?`, `max_files` `1..=20`, `max_kb` `1..=20480`, `accept` `minItems: 1`), `ImageColumn` (nhánh `type: "image"` trong `Column`, giữ `sortable`/`searchable`/`hide_below` và thêm `rounded?: "md" | "full"`), `ImageEntry` (nhánh `type: "image"` trong `Entry`, giữ `span` và thêm `multiple?`), `FileItem` (`value`, `url` khớp `^/`, `name?`, `mime?`, `size? ≥ 0` — đồng thời là thân phản hồi `200` của `POST _uploads`). Mở rộng `Record` thêm `files?: { [field]: FileItem[] }` và `Row` thêm `media?: { [field]: string (pattern ^/) }`. Route `_uploads`, `_files`, header bảo mật và mã lỗi `413`/`415`/`422`/`429` ghi ở `http-contract.md` §3, §4, §5, §6, §7.
- **Nhiều panel trong một ứng dụng:** thêm `$defs` `PanelLink` (`id`, `name`, `path`, `current?`); mở rộng `Page` thêm `panels?: PanelLink[]` (`minItems: 2`, chỉ phát khi người dùng truy cập được từ 2 panel trở lên). Không có route mới; quy ước ghi ở `http-contract.md` §4.
- **Trung tâm thông báo:** thêm `$defs` `NotificationsConfig` (`unread_count ≥ 0`, `poll_seconds?: 30..=300`), `PanelNotificationItem` (`id`, `status` dùng cùng enum `success|warning|danger|info` với `Notification`, `title`, `body?`, `href?` khớp `^/`, `read`, `created_at` dạng `date-time`), `NotificationsListResponse` (`unread_count ≥ 0`, `items: PanelNotificationItem[]` `maxItems: 50`), `NotificationsUnreadCount` (`unread_count ≥ 0`); mở rộng `Page` thêm `notifications?: NotificationsConfig`. Các route `_notifications`, `_notifications/{id}/read`, `_notifications/read-all` và quy tắc cô lập `(panel_id, user_id)` ghi ở `http-contract.md` §4, §5.
- **Màu thương hiệu theo panel:** mở rộng `Brand` thêm `color?` (`#rrggbb`). Renderer suy ra bộ token thương hiệu của panel (nền, nền khi di chuột, chữ màu thương hiệu trên nền sáng và tối, chữ trên nền thương hiệu) đạt tương phản AA; không có `color` thì giữ xanh Tino. `logo_url` (đã có từ `1.0`) thay hình lá ở thanh bên và trang đăng nhập.
- **Fixture:** thêm `page.shop-products-upload.json`, `page.shop-products-images.json`, `rows.shop-products-media.json`, `record.shop-product-files.json`, `file-item.staged.json`, `page.multi-panel.json`, `notifications-list.shop.json`, `notifications-unread-count.json`, `page.shop-dashboard-notifications.json` và cập nhật `page.all-kinds.json`.

## 1.4 · 16/12/2026 · quản lý bản ghi liên quan, xuất/nhập CSV, tìm kiếm toàn panel
Chỉ thêm, tương thích ngược 100% với `1.0` / `1.1` / `1.2` / `1.3`:
- **Quản lý bản ghi liên quan (Relation Managers):** thêm `$defs` `RelationKind` (`has_many` | `belongs_to_many`), `RelationCan` (`create` chỉ có nghĩa với `has_many`; `attach`/`detach` chỉ có nghĩa với `belongs_to_many`), `RelationManager`, `AttachRequest` (`{ id }`), `DetachRequest` (`{ ids }` `1..=100`); mở rộng `Page` thêm `relations?: RelationManager[]` (`minItems: 1`, bỏ khoá khi không có relation nào người dùng xem được). Bảng route `_relations` cùng thứ tự kiểm "cha trước, con sau" ghi ở `http-contract.md` §4.
- **Xuất và nhập CSV:** thêm `$defs` `CsvExportSpec` (`filename?`, `max_rows` `1..=50000`), `CsvImportColumn` (`name`, `label`, `required?`), `CsvImportSpec` (`max_rows` `1..=50000`, `max_kb` `1..=10240`, `columns` `minItems: 1`), `CsvImportResult` (`200`: `imported ≥ 1`, `notification`, không có `row_errors`), `CsvImportRowError` (`line ≥ 2`, `errors`), `CsvImportFailed` (`422` lỗi theo dòng: `message`, `row_errors` `1..=50`, `total_errors ≥ 1`); lỗi cả tệp dùng `ValidationError` có sẵn dưới khoá `file`. Mở rộng `Table` thêm `csv_export?: CsvExportSpec`, `csv_import?: CsvImportSpec`. Các route `_export`, `_import/{resource}/template`, `_import/{resource}` và mã lỗi (`200`, `413`, `422`, `429`) ghi ở `http-contract.md` §3, §4, §5, §6.
- **Tìm kiếm toàn panel (`⌘K`):** thêm `$defs` `GlobalSearchConfig` (`placeholder?`), `GlobalSearchHit` (`resource`, `resource_label`, `icon?` dùng `$ref` `Icon`, `key`, `title`, `subtitle?`, `href`), `GlobalSearchResponse` (`hits` `maxItems: 20`); mở rộng `Page` thêm `global_search?: GlobalSearchConfig`. Route `GET {path}/_search?q=` ghi ở `http-contract.md` §4, §5.
- **Fixture:** thêm `page.shop-customer-relations.json`, `page.shop-product-tags.json`, `page.shop-orders-csv.json`, `page.shop-products-csv.json`, `csv-import-result.ok.json`, `csv-import-failed.rows.json`, `global-search.shop.json`, `page.shop-dashboard-search.json` và cập nhật `page.all-kinds.json`.

## 1.3 · 15/12/2026 · bố cục form (Tabs, Grid 1–4 cột, Fieldset), xoá mềm & thùng rác, ChartWidget
Chỉ thêm, tương thích ngược 100% với `1.0` / `1.1` / `1.2`:
- **Bố cục biểu mẫu (`Tabs`, `Grid`, `Fieldset`):** thêm `$defs` `Fieldset`, `SectionItem` (`oneOf [Field, Fieldset]`), `FormTab`; mở rộng `Form` (`columns` lên `[1, 2, 3, 4]`, thêm `tabs?: FormTab[]`, `sections` đặt `minItems: 0` kèm `anyOf` bắt buộc có ít nhất một section hoặc có `tabs`), `Section` (thêm `columns?: 1|2|3|4`, `items?: SectionItem[]`, `fields` đặt `minItems: 0` kèm `anyOf` bắt buộc có ít nhất một field hoặc có `items`), và mở `span` của cả 12 loại trường form từ `["full"]` sang `["full", 1, 2, 3, 4]` (không đụng `Widget` hay `Entry`). Section không dùng `Fieldset` phát JSON y hệt `0.1`; section dùng `Fieldset` phát `fields: []` + `items`; form dùng tab phát `sections: []` + `tabs`.
- **Xoá mềm & thùng rác:** mở rộng `Table` (thêm `soft_deletes?: boolean`), `RowAction` (thêm `"restore"`, `"force_delete"`), `BulkAction` (thêm `"bulk_restore"`, `"bulk_force_delete"`), `RowCan` (thêm `restore?: boolean`, `force_delete?: boolean`, `trashed?: boolean`), `PageMeta` (thêm `trashed?: boolean`). Hợp đồng tham số `trashed=without|with|only` của `_rows`, các endpoint `restore` / `force_delete` / `bulk_restore` / `bulk_force_delete` và thứ tự kiểm quyền ghi ở `http-contract.md` §4, §5.
- **Widget biểu đồ (`ChartWidget`):** thêm `$defs` `ChartVariant`, `ChartValueFormat`, `ChartRangeOption`, `ChartWidget` (nhánh mới của `Widget.oneOf`), `ChartSeriesData`, `ChartWidgetData`. Tham số `GET {path}/_widgets/{id}?range=<key>` ghi ở `http-contract.md` §4, §5.
- **Fixture:** thêm `page.shop-product-form-tabs.json`, `page.shop-products-trashed.json`, `rows.shop-products-trashed.json`, `widget-data.chart-revenue.json`, `page.shop-dashboard-chart.json` và cập nhật `page.all-kinds.json`.

## 1.2 · 15/12/2026 · action tự định nghĩa, trang Xem (Infolist), trường chọn nhiều & thẻ
Chỉ thêm, tương thích ngược 100% với `1.0` / `1.1`:
- **Action tự định nghĩa:** thêm `$defs` `ActionConfirm`, `CustomAction`, `ActionRequest`; mở rộng `RowAction` (`oneOf` giữ `edit`/`delete`, thêm `view` và `CustomAction`), `BulkAction` (`oneOf` giữ `bulk_delete`, thêm `CustomAction`), `Table.header_actions`, `Page.actions`, `RowCan.actions`. Quy tắc `_action` custom ghi thêm ở `http-contract.md` §4.
- **Trang Xem chi tiết & Infolist:** thêm `$defs` `Infolist`, `InfolistSection`, `Entry` (`TextEntry`, `NumberEntry`, `MoneyEntry`, `BadgeEntry`, `BooleanEntry`, `DateEntry`), `InfolistRecord`; mở rộng `PageMeta.kind` (thêm `"view"`), `Page.infolist`, `RowAction` (thêm `"view"`), `RowCan.view`. Endpoint `GET {path}/_infolist/{resource}/{key}` ghi ở `http-contract.md` §2, §4.
- **Trường chọn nhiều & thẻ:** thêm `$defs` `FieldValue` (`Scalar | string[]`), `ChoiceWithDescription`, `MultiSelectField` (`multi_select`), `CheckboxListField` (`checkbox_list`), `RadioField` (`radio`), `TagsField` (`tags`); mở rộng `Field.oneOf`, `DefaultValue` (thêm `string[]`), `Record.data` và `RecordInput` sang `FieldValue`, `Record.multi_labels`.
- **Fixture:** thêm `page.shop-orders-actions.json`, `page.shop-order-view.json`, `infolist-record.shop-order.json`, `action-request.custom-form.json`, `record.shop-product-multi.json`, `record-input.product-multi.json`, `rows.shop-orders.json` và cập nhật `page.all-kinds.json`.

## 1.1 · 15/12/2026 · thêm `Boot.demo_logins`
Trường tuỳ chọn `demo_logins` (mảng 1–5 `DemoLogin`: `label`, `email`, `password`) trong `Boot`, fixture `boot.demo.json`. Lý do: Sếp muốn trang đăng nhập của demo công khai có sẵn tài khoản để thử (15/12). Rust `Panel::demo_login`, Go `Panel.DemoLogin`; renderer điền sẵn tài khoản đầu. Không đặt thì không phát, panel cũ không đổi.

## 1.0 · 14/12/2026 · chốt
Bản đầu. Nút: cột `text`, `number`, `money`, `badge`, `toggle`, `date`; lọc `select`, `ternary`; action `edit`, `delete`, `bulk_delete`; trường `text`, `textarea`, `select`, `toggle`, `number`, `money`, `date`, `datetime`; widget `stats`, `table`. Phản hồi: `Boot`, `Page`, `Rows`, `Record`, `Saved`, `Options`, `ActionResult`, `Me`, `Error`, `ValidationError`, `StatsData`, `TableWidgetData`; thân gửi `LoginRequest`, `RecordInput`, `BulkActionRequest`.
Không có ở v1 (thêm sau theo luật trên): widget `chart`, action tuỳ chỉnh, chọn nhiều, tải tệp, trang Xem.

## 1.0 · 14/12/2026 · ghi thêm vào `http-contract.md` §6 (không đổi kiểu)
Renderer kiểm `GET _me` trước mỗi lệnh ghi, giữ form khi gặp `401` lúc còn chữ chưa lưu, `PATCH` chỉ gửi trường đã đổi (tds-04 P8). Máy chủ không đổi; bản Go không phải làm gì thêm.

## 1.0 · 14/12/2026 · `http-contract.md` §7 (không đổi kiểu)
Header bảo mật có cả trên `405` (sai phương thức): máy chủ Rust đặt middleware header thêm ở tầng toàn cục (review P8, L9). Bản Go làm tương tự.

## 1.0 · 14/12/2026 · `http-contract.md` §4 (không đổi kiểu)
Bộ đếm đăng nhập: thay bộ đếm theo tài khoản (5 lần / 15 phút) bằng bộ đếm theo tài khoản và IP (5 lần / 15 phút) cộng trần rộng theo tài khoản trên mọi IP (50 lần / 60 phút); bộ đếm theo IP giữ nguyên. Lý do ở `docs/quyet-dinh.md` §13 (review P8, M2). Bản Go làm tương tự.
