# Kiến trúc Tinoleaf 0.1.0

Tài liệu cho người bảo trì: dữ liệu đi thế nào, route nào làm gì, ai giữ tệp nào. Lý do của từng lựa chọn nằm ở
`docs/quyet-dinh.md`; hợp đồng giữa máy chủ và renderer ở `schema/v1/http-contract.md`.

## 1. Ba phần và một hợp đồng

```
app Laravel for Rust ──▶ crates/tinoleaf ──JSON schema v1──▶ renderer (crates/tinoleaf-react/dist) ──▶ trình duyệt
     model, policy           builder, route, quyền,                 React + Tino Design System v2,
     resource, widget         tìm kiếm, lệnh sinh mã                 nhúng trong binary của app
```

- **App** khai `Panel` (resource, widget, quyền vào panel) và mỗi `Resource` (model, bảng, form, input, policy,
  `query(user)`). Builder nhận cột có kiểu (`TextColumn::make(Product::name)`): gõ sai tên hoặc sai kiểu cột thì
  `cargo build` báo lỗi.
- **`crates/tinoleaf`** biến khai báo thành route, kiểm quyền, đọc ghi qua model của app, trả JSON đúng
  `schema/v1/tinoleaf.schema.json`. Không có HTML nào ngoài trang khung.
- **Renderer** chỉ đọc JSON và vẽ. Không biết model, không giữ quyền: nút nào hiện là do máy chủ gửi `_can`.
  `crates/tinoleaf-react` nhúng bản dựng `dist/` (JS, CSS, font) bằng `laravel::embed!` và phục vụ qua
  `vendor_asset("tinoleaf", …)`.
- **Schema v1** trung lập ngôn ngữ: bản cho Laravel for Go sau này phát cùng JSON, dùng chung renderer. Kiểu Rust
  ở `src/schema/`, JSON Schema + `fixtures/` ở `schema/v1/`, kiểu TypeScript sinh ra ở `schema/v1/types.gen.ts`.
  Test `tests/schema_v1.rs` kiểm mọi fixture và mọi phản hồi mẫu theo JSON Schema. Đổi schema theo luật trong
  `schema/v1/CHANGELOG.md` (chỉ thêm trong v1).

## 2. Khởi động

`TinoleafServiceProvider::<React>::new().panel(crate::admin::panel)` trong `src/app.rs` của app:

1. `register`: đăng ký lệnh (`tinoleaf:install`, `make:tinoleaf-resource`), tài nguyên tĩnh của renderer, rồi
   route của từng panel (mục 3).
2. `boot`: từ chối cache `discard` (bộ đếm đăng nhập không đếm được), cảnh báo cache `memory`; cảnh báo khi CSDL
   không phải SQLite (tìm không dấu chỉ có trên SQLite ở 0.1.0); `Panel::check()` mọi panel
   (`src/panel_check.rs`): slug, khoá, quan hệ có resource đích, cột lọc và sắp xếp có thật, id widget. Sai thì
   app dừng với câu nói cách sửa, thay vì lỗi ở request sau này.

## 3. Route

Tất cả nằm trong nhóm `web` của app (phiên, cookie, CSRF của framework) dưới `{path}` của panel
(`src/http/mod.rs`):

| Route | Ai vào | Việc |
|---|---|---|
| `POST _login`, `POST _logout` | khách / mọi người | đăng nhập, đăng xuất (mục 4) |
| `GET _me` | panel | người đang đăng nhập |
| `GET _schema?page=` | panel | khung trang: menu (nhóm, số cạnh mục), bảng, form, widget mà người này được thấy |
| `GET _rows/{resource}` | `view_any` | dòng của bảng: tìm, lọc, sắp xếp, phân trang, `_can` từng dòng |
| `POST/GET/PATCH/DELETE _records/{resource}[/{key}]` | `create` / `view` / `update` / `delete` | một bản ghi |
| `POST _action/{resource}/bulk_delete` | `delete` từng bản ghi | xoá hàng loạt |
| `GET _options/{resource}/{field}` | quyền của form hoặc bộ lọc + `view_any` của resource đích | lựa chọn của ô chọn quan hệ |
| `GET _widgets/{id}` | `can_view` của widget | số liệu hoặc dòng của một widget |
| `GET /`, `GET /{*rest}` | mọi người | trang khung HTML (mục 6); đường dẫn bắt đầu bằng `_` mà không có route thì `404` |

"panel" nghĩa là qua middleware `PanelAccess` (`src/http/access.rs`): khách `401`; đã đăng nhập mà không qua
`access(..)` hoặc `login_guard(..)` thì `403`. `login_guard` kiểm ở mọi request, nên khoá tài khoản là đóng luôn
các phiên đang mở.

Thứ tự trong mỗi handler: tìm resource theo slug → kiểm quyền → đọc dữ liệu qua `R::query(user)` (chỉ bản ghi
người này được thấy, kể cả khi đọc theo khoá) → chiếu dòng chỉ gồm cột đã khai và tiêu đề quan hệ
(`src/http/rows.rs`, `records.rs`). Tên cột trong `sort`, `filter[..]`, ô tìm phải có trong khai báo bảng; giá trị
luôn bind, `LIKE` được thoát.

## 4. Đăng nhập

`src/http/auth.rs`, đúng thứ tự trong `http-contract.md` §4: cắt khoảng trắng email → lấy lượt của bộ đếm theo
IP, theo tài khoản và IP, rồi theo tài khoản (nguyên tử, trước khi kiểm mật khẩu; hết lượt `429`) → `Auth::validate` (không giữ phiên)
→ `view_panel` và `login_guard` → sai ở bất kỳ bước nào trả **cùng một** `422` → đúng thì đổi id phiên, cookie ghi
nhớ chỉ khi được yêu cầu, `204`. Bộ đếm nằm ở cache mặc định của app (`laravel::rate_limit`).

## 5. Header bảo mật

`SecurityHeaders` (`src/http/headers.rs`) đặt **đầu** nhóm `web`, lọc theo `{path}`, nên có trên mọi phản hồi của
panel kể cả lỗi của framework (`401`, `403` CSRF, `404`, `422`, `429`): CSP chỉ `self` (không script nội tuyến,
`frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy: same-origin`. CSRF là middleware của framework, giữ nguyên; renderer chép cookie `XSRF-TOKEN`
sang header `X-XSRF-TOKEN` (`http-contract.md` §3).

## 6. Trang khung

`src/http/shell.rs` trả một trang HTML tối thiểu: `<title>` là tên thương hiệu của panel, link CSS và JS của
renderer, và `data-boot` (phiên bản schema, thông tin panel) đã thoát HTML. Renderer đọc `data-boot`, gọi `_me`
rồi `_schema?page=` của trang đang mở (trang tổng quan có page id rỗng).

## 7. Các mô-đun của `crates/tinoleaf/src`

| Mô-đun | Việc |
|---|---|
| `panel.rs`, `panel_check.rs`, `provider.rs` | khai panel, kiểm lúc khởi động, provider |
| `resource.rs`, `table.rs`, `form.rs`, `column*`, `field*`, `filter.rs`, `action.rs`, `widget/` | builder và trait `Resource` |
| `value.rs`, `label.rs`, `i18n.rs` | kiểu giá trị mà builder nhận, nhãn, chữ của Tinoleaf theo ngôn ngữ panel |
| `schema/` | kiểu Rust của schema v1 (phát ra JSON) |
| `http/` | route, quyền, đăng nhập, header, trang khung |
| `search/` | tìm không phân biệt hoa thường; trên SQLite bỏ dấu tiếng Việt ở cả hai phía |
| `commands/` | `tinoleaf:install`, `make:tinoleaf-resource` (đọc tệp model bằng `syn`, policy mặc định từ chối) |
| `renderer.rs` | trait `Renderer` mà `tinoleaf-react` cài |

## 8. Ai giữ tệp nào

Hai phiên làm chung repo, không sửa tệp của nhau:

| Đường dẫn | Giữ |
|---|---|
| `Cargo.toml`, `Cargo.lock`, `crates/tinoleaf/`, `schema/v1/`, `examples/shop/`, `docs/`, `README.md`, `CHANGELOG.md`, `LICENSE`, `scripts/watch-ecosystem.sh`, `.github/workflows/ci-rust.yml` | phần Rust (tds-03) |
| `renderer/`, `crates/tinoleaf-react/` (`src/lib.rs`, `dist/`), `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `scripts/{build-embed,check-dist,check-tino-ui}.mjs`, `.github/workflows/ci-web.yml` | renderer (tds-04) |
| `site/` (trừ `site/package.json`), `.github/workflows/ci-site.yml` | trang tài liệu (tds-04 P7) |

`examples/shop` là test tích hợp của cả hai: test Rust ở `examples/shop/tests/`, test e2e của renderer chạy
`examples/shop/scripts/run-shop-e2e.sh`, trang tài liệu lấy đoạn mã giữa `// docs:start <id>` và `// docs:end`.
