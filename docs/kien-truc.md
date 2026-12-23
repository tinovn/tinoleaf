# Kiến trúc Tinoleaf

Tài liệu cho người bảo trì: dữ liệu đi thế nào, route nào làm gì, ai giữ tệp nào. Lý do của từng lựa chọn nằm ở
[`docs/quyet-dinh.md`](quyet-dinh.md); hợp đồng giữa máy chủ và renderer ở
[`schema/v1/http-contract.md`](../schema/v1/http-contract.md).

## 1. Ba phần và một hợp đồng

```
app Laravel for Rust ──▶ crates/tinoleaf     ──┐
app Laravel Go       ──▶ go/                 ──┼──JSON schema v1──▶ renderer (*/dist) ──▶ trình duyệt
app Laravel PHP 13   ──▶ php/src (Tinoleaf\) ──┘                     React + Tino Design System v2
```

- **App** khai `Panel` (resource, widget, quyền vào panel) và mỗi `Resource` (model, bảng, form, input/rules, policy,
  `query(user)`). Rust (`TextColumn::make(Product::name)`) và Go (`NewTextColumn(&p.Name)`) kiểm kiểu cột lúc biên
  dịch; PHP (`TextColumn::make('name')`) kiểm cấu trúc lúc khởi động (`Panel::check()`) và kiểm tên cột thật với
  CSDL qua `php artisan tinoleaf:check`.
- **Gói máy chủ** (`crates/tinoleaf`, `go/`, `php/src`) biến khai báo thành route, kiểm quyền, đọc ghi qua model của
  app, trả JSON đúng [`schema/v1/tinoleaf.schema.json`](../schema/v1/tinoleaf.schema.json). Không có HTML nào ngoài
  trang khung.
- **Renderer** chỉ đọc JSON và vẽ. Không biết model, không giữ quyền: nút nào hiện là do máy chủ gửi `_can`. Bản dựng
  `dist/` (JS, CSS, font) giống nhau từng byte ở ba nơi: `crates/tinoleaf-react/dist` (`laravel::embed!`), `go/dist`
  (`//go:embed dist`) và `php/dist` (phục vụ qua route `/vendor/tinoleaf/{file}?id=<băm>` mà không cần
  `vendor:publish`).
- **Schema v1** trung lập ngôn ngữ: ba bản Rust (`crates/tinoleaf/src/schema/`), Go (`go/schema/`) và PHP
  (`php/src/Schema/`) phát cùng JSON `1.13` và dùng chung renderer. JSON Schema + `fixtures/` nằm ở `schema/v1/`, kiểu
  TypeScript sinh ra ở `schema/v1/types.gen.ts`. Mọi fixture và phản hồi mẫu đều được kiểm theo JSON Schema trong test
  của từng bản (`crates/tinoleaf/tests/schema_v1.rs`, `go/`, và `php/tests/` với `opis/json-schema`). Đổi schema theo
  luật trong [`schema/v1/CHANGELOG.md`](../schema/v1/CHANGELOG.md) (chỉ thêm trong v1).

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

Panel có `sign_in(provider)` (`src/sign_in.rs`) thì ứng dụng trả lời thay `Auth::validate`; giới hạn thử, `view_panel`,
`login_guard` và việc đổi id phiên không đổi. Dữ liệu chờ mã nằm trong phiên dưới
`tinoleaf.{panel}.pending_sign_in`, hết hạn sau 5 phút. Bị từ chối hoặc lỗi thì phần provider ghi vào phiên được
hoàn lại.

## 5. Header bảo mật

`SecurityHeaders` (`src/http/headers.rs`) đặt **đầu** nhóm `web`, lọc theo `{path}`, nên có trên mọi phản hồi của
panel kể cả lỗi của framework (`401`, `403` CSRF, `404`, `422`, `429`): CSP chỉ `self` (không script nội tuyến,
`frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
`Referrer-Policy: same-origin`. CSRF là middleware của framework, giữ nguyên; renderer chép cookie `XSRF-TOKEN`
sang header `X-XSRF-TOKEN` (`http-contract.md` §3).

`Panel::content_sources` (`src/content_sources.rs`) chỉ thêm được vào `connect-src`, `media-src`, `img-src`,
`worker-src`, `frame-src`; chính sách `sandbox` của tệp tải lên không đổi.

## 6. Trang khung

`src/http/shell.rs` trả một trang HTML tối thiểu: `<title>` là tên thương hiệu của panel, link CSS và JS của
renderer, và `data-boot` (phiên bản schema, thông tin panel) đã thoát HTML. Renderer đọc `data-boot`, gọi `_me`
rồi `_schema?page=` của trang đang mở (trang tổng quan có page id rỗng).

## 7. Các mô-đun của `crates/tinoleaf/src`

| Mô-đun | Việc |
|---|---|
| `panel.rs`, `panel_check.rs`, `provider.rs` | khai panel, kiểm lúc khởi động, provider |
| `app_component.rs`, `sign_in.rs`, `content_sources.rs` | chỗ nối cho ứng dụng: component React, nơi kiểm đăng nhập, nguồn thêm vào CSP |
| `resource.rs`, `table.rs`, `form.rs`, `column*`, `field*`, `filter.rs`, `action.rs`, `widget/` | builder và trait `Resource` |
| `value.rs`, `label.rs`, `i18n.rs` | kiểu giá trị mà builder nhận, nhãn, chữ của Tinoleaf theo ngôn ngữ panel |
| `schema/` | kiểu Rust của schema v1 (phát ra JSON) |
| `http/` | route, quyền, đăng nhập, header, trang khung |
| `search/` | tìm không phân biệt hoa thường; trên SQLite bỏ dấu tiếng Việt ở cả hai phía |
| `commands/` | `tinoleaf:install`, `make:tinoleaf-resource` (đọc tệp model bằng `syn`, policy mặc định từ chối) |
| `renderer.rs` | trait `Renderer` mà `tinoleaf-react` cài |

## 8. Bản Laravel PHP (`php/`)

Gói Composer `tinovn/tinoleaf` đặt [`composer.json`](../composer.json) ở gốc repo, ánh xạ PSR-4 `Tinoleaf\` →
`php/src/`, yêu cầu Laravel `^13.0` và PHP `^8.4` (`ext-fileinfo`, `ext-intl`, `ext-mbstring`, `ext-pdo`). Bản PHP
phát cùng `schema/v1` (`1.13`) và tuân thủ đúng [`schema/v1/http-contract.md`](../schema/v1/http-contract.md) như
Rust và Go.

- **Khởi động & tích hợp app:** Laravel tự khám phá `Tinoleaf\TinoleafServiceProvider`. Ứng dụng khai mỗi panel bằng
  một lớp kế thừa `Tinoleaf\PanelProvider` (`panel(Panel $panel): Panel`) đăng ký trong `bootstrap/providers.php`, và
  mỗi tài nguyên kế thừa `Tinoleaf\Resource` (`query(Authenticatable $user): Builder`, `table()`, `form()`,
  `infolist()`, `rules()`). Phân quyền dùng Laravel Policy chuẩn (`viewAny`, `view`, `create`, `update`, `delete`,
  `restore`, `forceDelete`), mặc định từ chối. `Panel::check()` kiểm cấu trúc lúc khởi động (không chạm CSDL); lệnh
  `php artisan tinoleaf:check` kiểm tiếp bảng và cột thật qua `Schema::getColumns`.
- **Renderer dùng chung (`php/dist`):** `php/dist/` là bản chép trùng từng byte với `crates/tinoleaf-react/dist/` và
  `go/dist/` (`scripts/build-embed.mjs` ghi cả ba nơi, `scripts/check-dist.mjs` và `ci-php` so lệch).
  `TinoleafServiceProvider` gắn route `/vendor/tinoleaf/{file}?id=<băm>` (`AssetController`) để phục vụ trực tiếp
  từ `php/dist/` mà không cần `vendor:publish`.
- **HTTP, bảo mật & tìm kiếm:** `PanelMiddleware` chèn đầu kernel HTTP toàn cục, lọc theo `{path}` để đặt header bảo
  mật cho mọi phản hồi (kể cả `404`, `405`) và đổi `419` `TokenMismatchException` sang `403` +
  `X-CSRF-Error: token-mismatch`. `PanelAccess` kiểm `access()` và `loginGuard()` ở mọi request; `LoginRateLimiter`
  lấy lượt qua `RateLimiter::increment()` trước `Auth::guard()->validate()`. `SqliteFold` đăng ký hàm `tinoleaf_fold`
  qua sự kiện `ConnectionEstablished` (`Pdo\Sqlite::createFunction`); PostgreSQL dùng `translate()` và MySQL / MariaDB
  dùng `replace()` lồng.

| Mô-đun `php/src/` | Việc |
|---|---|
| `Panel.php`, `PanelProvider.php`, `Resource.php`, `Tinoleaf.php`, `TinoleafManager.php`, `TinoleafServiceProvider.php` | khai panel/resource, vòng đời boot, đăng ký route/lệnh/tài nguyên, móc `useTotpCipher` / `verifyTotp` |
| `Schema/` | kiểu PHP của `schema/v1` (mã hoá JSON khớp `tinoleaf.schema.json`) |
| `Check/` | `PanelChecker`, `ResourceInspector` — kiểm cấu trúc lúc khởi động |
| `Http/` | `PanelRoutes`, `Middleware/` (`PanelMiddleware`, `PanelAccess`), `Controllers/` (auth, schema, rows, records, infolist, actions, relations, trash, csv, search, uploads, widgets, notifications, profile, shell, asset) |
| `Auth/` | `LoginRateLimiter`, `Totp`, `TotpVerifier`, `TwoFactorManager`, `QrSvg` |
| `Search/` | `Fold`, `Search`, `SqliteFold` — tìm tiếng Việt không dấu SQLite / PostgreSQL / MySQL |
| `Database/`, `Tables/`, `Forms/`, `Infolists/`, `Actions/`, `Relations/`, `Widgets/`, `Uploads/`, `Notifications/` | builder và tầng đọc/ghi Eloquent |
| `Console/` | `tinoleaf:install`, `make:tinoleaf-resource`, `make:tinoleaf-user`, `tinoleaf:check`, `tinoleaf:reset-2fa`, `tinoleaf:prune-uploads` |

- **Kiểm thử bản PHP:**
  - **PHPUnit + JSON Schema:** `vendor/bin/phpunit -c php/phpunit.xml` (PHPUnit 13 + Orchestra Testbench 11 +
    `opis/json-schema`) kiểm đọc/ghi toàn bộ `schema/v1/fixtures/` và xác thực JSON Schema; `php/examples/shop` chạy
    bộ feature test bằng `php artisan test`. Workflow `.github/workflows/ci-php.yml` chạy `php` (Pint, PHPStan mức 6,
    PHPUnit, Shop, `diff -r php/dist crates/tinoleaf-react/dist`) và `php-db` (PHPUnit trên PostgreSQL 18 và MySQL
    8.4 qua `TINOLEAF_TEST_DATABASE_URL`).
  - **e2e của renderer:** `E2E_SHOP=php bash scripts/e2e.sh` khởi chạy `php/examples/shop/scripts/run-shop-e2e.sh` và
    chạy nguyên bộ Playwright trong `renderer/e2e/` không sửa ca nào.

## 9. Ai giữ tệp nào

Các phần trong cùng repo tách ranh giới rõ ràng:

| Đường dẫn | Phần |
|---|---|
| `Cargo.toml`, `Cargo.lock`, `crates/tinoleaf/`, `schema/v1/`, `examples/shop/`, `docs/`, `README.md`, `CHANGELOG.md`, `LICENSE`, `scripts/watch-ecosystem.sh`, `.github/workflows/ci-rust.yml` | phần Rust và hợp đồng `schema/v1` |
| `go/`, `go/examples/shop/`, `.github/workflows/ci-go.yml` | bản Laravel Go (`go/dist` dựng từ renderer) |
| `composer.json`, `composer.lock`, `pint.json`, `php/src/`, `php/tests/`, `php/database/`, `php/examples/shop/`, `php/phpunit.xml`, `php/phpstan.neon`, `.github/workflows/ci-php.yml` | bản Laravel PHP (`php/dist` dựng từ renderer) |
| `renderer/`, `crates/tinoleaf-react/` (`src/lib.rs`, `dist/`), `go/dist/`, `php/dist/`, `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `scripts/{build-embed,check-dist,check-tino-ui}.mjs`, `.github/workflows/ci-web.yml` | renderer dùng chung |
| `site/` (trừ `site/package.json`), `.github/workflows/ci-site.yml` | trang tài liệu (PHP, Rust, Go; tiếng Việt & tiếng Anh) |

Ba ứng dụng mẫu `examples/shop` (Rust), `go/examples/shop` (Go) và `php/examples/shop` (PHP) là test tích hợp chung
của máy chủ và renderer: mỗi bản có bộ test riêng, chạy chung bộ e2e của renderer qua `E2E_SHOP=rust|go|php`, và cung
cấp đoạn mã mẫu giữa `// docs:start <id>` và `// docs:end` cho trang tài liệu.
