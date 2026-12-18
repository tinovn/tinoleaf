# Tinoleaf

Tinoleaf is an admin panel for [Laravel for Rust](https://laravel.com/rust). You declare resources, tables, forms, and dashboard widgets in typed Rust. The server serves schema JSON v1 together with only the records and fields your policies allow, and an embedded React renderer draws the interface with Tino Design System v2.

## Why Tinoleaf

- **Vietnamese first, English included:** panels default to Vietnamese (`Locale::Vi`) and the `Asia/Ho_Chi_Minh` time zone, with English (`Locale::En`) built in.
- **VND money:** `MoneyColumn` and `MoneyInput` default to `VND` and exchange integer amounts in the smallest currency unit, formatted by the renderer.
- **Accent-insensitive search:** search on SQLite, PostgreSQL, and MySQL / MariaDB matches Vietnamese text regardless of diacritics, `đ`/`Đ`, Unicode composition (NFC/NFD), or letter case while escaping `LIKE` wildcards.
- **Tino Design System v2:** `tinoleaf-react` embeds the compiled React renderer bundle in the application binary via `laravel::embed!("dist")`, requiring no Node runtime in production.
- **Typed builders checked at boot:** columns, infolist entries, and fields take typed model columns (`TextColumn::make(Product::name)`) checked by `cargo build`, and `Panel::check` verifies panel access rules, paths, slugs, relationships, uploads, and widgets at startup.
- **Deny-by-default code generators:** `tinoleaf:install` and `make:tinoleaf-resource` never overwrite existing files, omit sensitive model fields, and generate policies where all resource permissions return `false` until edited.
- **Language-neutral schema v1:** `schema/v1/tinoleaf.schema.json` and the HTTP contract do not depend on Rust; the Laravel Go edition (`go/`) emits the exact same JSON and shares the embedded renderer byte for byte.

## Status

Version `0.2.11`. The source repository is public under the MIT license; the Rust crates are installed via git and are not published on crates.io yet.

The Laravel Go version (`go/`, module `github.com/tinovn/tinoleaf/go`, tag `go/v0.2.11`) has the same scope as `0.2.11`: same schema v1 (`1.12`), same HTTP contract, the same embedded renderer, and the renderer's end-to-end suite passes unchanged against its Shop example. See [`go/README.md`](go/README.md).

## Support matrix

| | Supported in 0.2.11 | Tested |
|---|---|---|
| `laravel-rust` | `>= 0.3.0, < 0.4` | 0.3.0 |
| Rust | `>= 1.99`, edition 2024 | 1.99.1 |
| SQLite | yes, with accent-insensitive Vietnamese search | every CI run (`examples/shop` and crate tests) |
| PostgreSQL | yes, with accent-insensitive Vietnamese search (`translate`) | every CI run on PostgreSQL 18 (`ci-db`: crate tests and `examples/shop`) |
| MySQL | yes (MySQL / MariaDB), with accent-insensitive Vietnamese search | every CI run on MySQL 8.4 (`ci-db`: crate tests and `examples/shop`) |
| Browsers | evergreen browsers with ES2022 modules | Chromium in the renderer end-to-end tests |
| Panel languages | Vietnamese (default), English | both |
| Money | VND by default; any ISO 4217 currency stored as an integer in its smallest unit | VND |

## Getting started

1. Add `tinoleaf` and `tinoleaf-react` as git dependencies in `Cargo.toml`. `tinoleaf` enables only the `database` feature of `laravel-rust`; your application chooses the database driver feature on `laravel-rust` (`database-sqlite`, `database-postgres`, or `database-mysql`; see [`docs/quyet-dinh.md`](docs/quyet-dinh.md)):

   ```toml
   [dependencies]
   tinoleaf = { git = "https://github.com/tinovn/tinoleaf", tag = "v0.2.11" }
   tinoleaf-react = { git = "https://github.com/tinovn/tinoleaf", tag = "v0.2.11" }
   ```

2. Register `TinoleafServiceProvider` in `src/app.rs` (omit `.panel(crate::admin::panel)` on the first run before step 3 creates `src/admin/mod.rs`, then add it as printed by `tinoleaf:install`):

   ```rust
   use tinoleaf::TinoleafServiceProvider;
   use tinoleaf_react::React;
   ```

   ```rust
           .with_providers(|providers| {
               providers.add(TinoleafServiceProvider::<React>::new().panel(crate::admin::panel));
           })
   ```

3. Scaffold the panel, admin policy, `make:tinoleaf-user` command, and panel test, then add the module lines printed by the command to `src/lib.rs`, `src/console/mod.rs`, and `src/app.rs`:

   ```sh
   cargo run -- tinoleaf:install
   ```

4. Generate a resource and its policy from a model, register the printed module and `.resource::<resources::ProductResource>()` lines, and edit `src/policies/product.rs` (every generated permission returns `false` until edited):

   ```sh
   cargo run -- make:tinoleaf-resource Product --generate
   ```

5. Create an admin user, run the application, and open `/admin`:

   ```sh
   cargo run -- make:tinoleaf-user
   cargo run
   ```

## Example

Panel declaration from [`examples/shop/src/admin/mod.rs`](examples/shop/src/admin/mod.rs):

```rust
pub fn panel() -> Panel<User> {
    Panel::make("admin")
        .path("/admin")
        .brand("Shop")
        .locale(Locale::Vi)
        .access(AdminPolicy::view_panel)
        .login_guard(AdminPolicy::login_guard)
        .navigation_group("Bán hàng")
        .resource::<resources::OrderResource>()
        .resource::<resources::CustomerResource>()
        .navigation_group("Hàng hoá")
        .resource::<resources::ProductResource>()
        .resource::<resources::CategoryResource>()
        .widget(dashboard::numbers())
        .widget(dashboard::latest_orders())
}
```

Product table excerpt from [`examples/shop/src/admin/resources/product.rs`](examples/shop/src/admin/resources/product.rs):

```rust
    fn table(table: Table<Product>) -> Table<Product> {
        table
            .column(
                TextColumn::make(Product::name)
                    .label("Sản phẩm")
                    .searchable()
                    .sortable(),
            )
            .column(
                TextColumn::make(Product::sku)
                    .label("SKU")
                    .mono()
                    .searchable()
                    .sortable()
                    .hide_below(Breakpoint::Md),
            )
            .column(
                TextColumn::make(Product::category_id)
                    .label("Danh mục")
                    .relationship(Category::name)
                    .hide_below(Breakpoint::Md),
            )
            .column(MoneyColumn::make(Product::price).label("Giá").sortable())
            // ...
    }
```

See [`examples/shop`](examples/shop) for the complete two-panel sample application (`/admin` and `/warehouse`), including custom actions, view pages and infolists, array fields, tabbed form layouts, soft deletes, relation managers, CSV export and import, global search, file uploads, database notifications, profile with two-step sign-in and sessions, chart/stats/table widgets, and integration tests.

## Security

Tinoleaf denies by default and keeps every decision on the server; the renderer only draws what it receives.

- **Permissions.** Every resource implements five checks (`can_view_any`, `can_view`, `can_create`, `can_update`, `can_delete`) with no permissive default; `can_restore` and `can_force_delete` default to `false`; every custom action declares `can_run` and CSV export/import declares its own check. Generated policies return `false` until edited. The panel itself is gated by `access(..)` and `login_guard(..)` on every request, so locking an account immediately stops its open sessions.
- **Row scoping.** `query(user)` is applied to every read and write, including lookups by key (`404` outside the scope), soft-delete trash operations, custom and bulk actions, relation managers, CSV export, global search, table widgets, relationship titles, and option lists (through the target resource's `query(user)` and `can_view_any`). Permission is checked before data is read or input is validated (`403` before `422`). A write may only point a relationship at a record the user may list in the related resource, and must leave the record inside `query(user)`; otherwise nothing is written.
- **What leaves the server.** Rows and infolists contain only declared columns/entries plus `_can` flags; writes go through typed `CreateInput` / `UpdateInput` structs, so undeclared fields cannot be mass-assigned. File uploads verify magic bytes, refuse SVG/HTML/scripts, store staged and final files under random names, and serve `_files` with `nosniff` and a `sandbox` policy only to users who may view the record. Errors never carry SQL: a failing widget returns a generic `500` and is reported through `laravel::report`.
- **Sign-in and profile.** `POST _login` takes an attempt from an IP limit (20 per 15 minutes, IPv6 by `/64`), an account-and-IP limit (5 per 15 minutes, NFKD accent- and width-normalized), and a wide account limit (50 per hour from any IP) before checking the password, checks `access` and `login_guard` before keeping a session, answers every failure with the same `422`, and rotates the session id on success. Optional TOTP two-step sign-in (`_login/2fa`) encrypts secrets with `APP_KEY`, hashes recovery codes, and limits code guesses to 5 per 5 minutes. Counters live in the app's default cache: use a shared store (`database`, `redis`) when the app runs several processes.
- **Requests.** Sort, filter, and search names must be declared on the table; values are always bound; `LIKE` wildcards are escaped; `q` is capped at 100 characters, bulk actions at 100 ids, `per_page` at 10/25/50/100, global search at 60/min, and CSV export/import at 10/min with formula-cell neutralization. CSRF is the framework's middleware, unchanged.
- **Headers.** Every response under the panel path, including framework errors, carries a `self`-only Content-Security-Policy with `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, and `Cache-Control: no-store`.

The full request rules are in [`schema/v1/http-contract.md`](schema/v1/http-contract.md); accepted limitations are listed in [`CHANGELOG.md`](CHANGELOG.md). Report a vulnerability privately to the maintainers, not in a public issue.

## Repository layout

| Path | Description |
|---|---|
| `crates/tinoleaf` | Core Rust crate: schema v1 types, typed builders (tables, forms, infolists, actions, relation managers, widgets), `Resource` trait, service provider, HTTP endpoints, multi-dialect Vietnamese search, uploads, notifications, profile/2FA, and console generators. |
| `crates/tinoleaf-react` | Rust crate embedding the prebuilt React renderer bundle (`dist/`) via `laravel::embed!("dist")`. |
| `schema/v1` | Language-neutral contract: `tinoleaf.schema.json`, JSON fixtures, generated TypeScript types (`types.gen.ts`), `http-contract.md`, and `CHANGELOG.md`. |
| `renderer` | React 19, Vite, and Tailwind CSS v4 frontend built with Tino Design System v2 that renders schema v1 responses. |
| `site` | Documentation site workspace package (`@tinoleaf/site`). |
| `examples/shop` | Sample two-panel bakery application on Laravel for Rust (`/admin` and `/warehouse`, SQLite default plus PostgreSQL/MySQL `.env` templates) with six admin resources, two warehouse resources, policies, dashboard widgets, seed data, and integration tests. |
| `go` | The Laravel Go version (module `github.com/tinovn/tinoleaf/go`): builders, HTTP endpoints, `fold`/`sqlitefold`, console generators, and the embedded renderer bundle (`go/dist`). |
| `go/examples/shop` | The same two-panel bakery application on Laravel Go, used by the renderer's end-to-end suite with `E2E_SHOP=go`. |
| `docs` | Engineering decisions, scope trade-offs, and accepted limitations (`docs/quyet-dinh.md`). |
| `scripts` | Build, bundle check, design-system guard, and ecosystem watch scripts (`build-embed.mjs`, `check-dist.mjs`, `check-tino-ui.mjs`, `watch-ecosystem.sh`). |

## Development

Requirements: Rust `>= 1.99` (`rust-toolchain.toml` pins `1.99.1`), `laravel-rust` `>= 0.3.0, < 0.4`, Node 26, and `pnpm` 11. Note that `cargo build -p tinoleaf` does not compile by itself because `tinoleaf` leaves the database driver feature to the application; run Cargo checks across `--workspace`.

Rust CI checks (`.github/workflows/ci-rust.yml` on SQLite; `.github/workflows/ci-db.yml` runs the crate and Shop tests again on PostgreSQL 18 and MySQL 8.4, each job on its own throwaway servers from `scripts/ci-services.sh`):

```sh
cargo fmt --all --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
```

Running the Rust suites against PostgreSQL 18 or MySQL 8.4:

```sh
TINOLEAF_TEST_DATABASE_URL="postgres://postgres@127.0.0.1:5432/tinoleaf_test" \
  cargo test -p tinoleaf --locked
TINOLEAF_TEST_DATABASE_URL="mysql://root@127.0.0.1:3306/tinoleaf_test" \
  cargo test -p tinoleaf --locked
```

Pass `-p shop` to run the `examples/shop` suite against the same database URL (and optionally `TINOLEAF_TEST_DB_CONNECTION=pgsql|mysql`).

Regenerate TypeScript types from `schema/v1/tinoleaf.schema.json`:

```sh
pnpm install
pnpm schema:types
```

Renderer and embedded bundle scripts (`package.json` and `renderer/package.json`):

```sh
pnpm -C renderer lint
pnpm -C renderer typecheck
pnpm -C renderer test
pnpm check:dist
pnpm build:embed
```

## Roadmap

The following items are outside `0.2.11`:

- **Databases and search:** sorting and searching across relationship columns; `simple_paginate`; accent folding beyond Vietnamese letters.
- **Tables, forms, and widgets:** widget query caching; aggregate columns over relationships and computed columns; settings page.
- **Under consideration, no date:** multi-tenancy (`{path}/{tenant}/...`), real-time collaboration (WebSocket / SSE), third-party plugin packaging, public REST / GraphQL API generation, built-in AI assistant. These are ideas, not commitments.
- **Framework and release:** upgrading to `laravel-rust` 0.4; known-device login cookie or account-unlock command; publishing the Rust crates on crates.io.

## Tiếng Việt

Tinoleaf là khu quản trị cho [Laravel for Rust](https://laravel.com/rust), nơi lập trình viên khai báo tài nguyên, bảng dữ liệu, biểu mẫu, trang Xem (Infolist), thao tác tuỳ chỉnh, quan hệ và ô thống kê bằng mã Rust có kiểm tra kiểu.
Máy chủ trả về lược đồ JSON v1 (`1.12`) kèm đúng phần dữ liệu mà chính sách phân quyền cho phép; bộ hiển thị React nhúng sẵn trong tệp thực thi vẽ giao diện theo Tino Design System v2.
Điểm cốt lõi: ưu tiên tiếng Việt (có sẵn tiếng Anh), tiền VND, tìm tiếng Việt không dấu trên SQLite, PostgreSQL và MySQL / MariaDB, kiểm tra cấu hình ngay khi khởi động (`Panel::check`), lệnh sinh mã mặc định từ chối mọi quyền, và lược đồ v1 trung lập ngôn ngữ: bản Laravel Go (`go/`, tag `go/v0.2.11`) dùng chung bộ hiển thị và hợp đồng HTTP.
Trạng thái hiện tại: phiên bản `0.2.11`, mã nguồn mở theo giấy phép MIT trên GitHub, hai crate Rust cài qua git và chưa phát hành trên crates.io.

Năm bước bắt đầu:
1. Thêm `tinoleaf` và `tinoleaf-react` làm phụ thuộc git (thẻ `v0.2.11`) trong `Cargo.toml`; ứng dụng tự chọn tính năng trình điều khiển cơ sở dữ liệu (`database-sqlite`, `database-postgres` hoặc `database-mysql`) trên `laravel-rust`.
2. Đăng ký `TinoleafServiceProvider::<React>` trong `src/app.rs`.
3. Chạy `cargo run -- tinoleaf:install` để tạo khung khu quản trị và dán các dòng khai báo mô-đun mà lệnh in ra.
4. Chạy `cargo run -- make:tinoleaf-resource Product --generate`, đăng ký tài nguyên vào khu quản trị và mở quyền trong `src/policies/product.rs` (mặc định từ chối tất cả).
5. Chạy `cargo run -- make:tinoleaf-user` để tạo tài khoản quản trị, khởi động ứng dụng và mở `/admin`.

## License

MIT. See [LICENSE](LICENSE).
