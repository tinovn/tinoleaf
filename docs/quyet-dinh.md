# Quyết định kỹ thuật

Mỗi mục: quyết định, lý do, ngày. Mục mới thêm ở cuối.

## 1. Phiên bản framework và Rust (14/12/2026)
- `laravel-rust = ">=0.3.0, <0.4"`. Ngày 14/12 crates.io vẫn chỉ có 0.3.0 (08/12); trước 1.0 mỗi minor có thể phá API (0.1 → 0.2 → 0.3 trong 8 ngày). Nâng minor: đọc `UPGRADE.md` của framework, chạy canary, ghi lý do vào đây. Canary thứ Hai hằng tuần chạy tay, không commit `Cargo.lock` của canary, không có job `cargo update` tự động.
- Rust ≥ 1.99, `rust-toolchain.toml` ghim 1.99.1 (bản framework 0.3 đòi).

## 2. Kết quả spike ngày 1 (14/12/2026)
Nhánh `spike/day1` (không merge), starter `laravel/rust` nhánh `0.x` @ `dba6abd`. 13 ca thử đều đạt.
- **Handler generic** (`rows::<U>`) đăng ký được trong `routing().web(...)` từ provider generic: chọn bậc **A** của thang dự phòng.
- **Middleware generic**: macro `#[middleware]` từ chối tham số kiểu; dùng struct `PanelAccess<U>` cài trait `laravel::http::Middleware` (người dùng qua `request.user::<U>()`, panel qua `laravel::resolve`).
- **Đăng nhập**: `Auth::validate` kiểm mật khẩu không giữ phiên (thời gian như nhau khi email lạ); `login` đổi id phiên; cookie ghi nhớ chỉ khi gọi `.remember(true)`. Bộ đếm thử dùng `laravel::rate_limit` trên cache của app: app chạy nhiều tiến trình phải dùng cache dùng chung (database, redis). IP theo `trust_proxies` của app.
- **Header bảo mật**: middleware prepend vào nhóm `web`, lọc theo `{path}`; nhờ vậy có cả trên `403` CSRF và lỗi của framework.
- **JSON và Inertia**: JSON thường đi qua middleware Inertia của starter không đổi; lỗi là JSON khi `Accept: application/json`.
- **Tên cột**: `Column::name()` là `const fn`; khoá model: `M::META.key.name()`. Framework không có `M::query()` generic công khai, nên trait `Resource` bắt buộc `query(user) -> Builder<M>` (lệnh sinh mã viết sẵn).
- **Kiểm dữ liệu sau kiểm quyền**: handler kiểm policy rồi gọi `request.validate::<T>()`; người không có quyền nhận `403`, không thấy `422`.
- **Thông báo kiểm dữ liệu**: framework chỉ có tiếng Anh, đổi được từng quy tắc (`.message`, `label`), không có chỗ đổi ngôn ngữ chung. Lệnh sinh mã viết chữ tiếng Việt; renderer không hiện `message` tổng của framework.
- **Tìm không dấu SQLite**: framework không cho đăng ký hàm SQLite; dùng `replace()` lồng quanh `lower()` (tên cột từ danh sách trắng) và `contains` của framework (tự thoát `%`, `_`, `\`). Quét cả bảng: chấp nhận ở 0.1.0; 0.2.0 xét cột tìm kiếm phụ hoặc `unaccent` của PostgreSQL.
- **Tính năng `database`**: crate thư viện chỉ bật `database` thì không biên dịch một mình (facade đòi một driver). `tinoleaf` bật `database`; `[dev-dependencies]` bật `database-sqlite` cho test; CI chạy cả workspace; `cargo package` sau này cần cờ driver.

## 3. Schema v1 trung lập ngôn ngữ (14/12/2026)
- Gốc hợp đồng là `schema/v1/tinoleaf.schema.json` + `fixtures/`, không phải kiểu Rust: bản Laravel Go sẽ phát cùng JSON và dùng chung `dist/` của renderer. Kiểu Rust ở `crates/tinoleaf/src/schema/` được **kiểm theo** JSON Schema: mọi fixture phải qua JSON Schema và đọc vào kiểu Rust rồi ghi ra không đổi (`tests/schema_v1.rs`); `page.all-kinds.json` phải dùng mọi loại nút. Không dùng `schemars` (JSON Schema sinh ra từ Rust mang hình serde, khó đọc với ngôn ngữ khác).
- Quy ước chung: thẻ `type`; trường tuỳ chọn thì bỏ khoá, không `null`; cờ `false` và mảng tuỳ chọn rỗng bỏ; khoá bản ghi luôn chuỗi; tiền số nguyên đơn vị nhỏ nhất; ngày giờ RFC 3339. Chi tiết: `schema/v1/http-contract.md`.
- `types.gen.ts` sinh từ JSON Schema bằng `json-schema-to-typescript` 16.0.0; CI so lệch.
- Lệch so với plan phase 1, có lý do:
  - Trang đăng nhập không đi qua `_schema` (không có `page.kind = login`): khung HTML mang `Boot` trong `data-boot`, đủ để vẽ trang đăng nhập. Không phải mở `_schema` cho khách, bớt một lần gọi.
  - Lựa chọn của `select`: có `options` là tĩnh, không có thì renderer gọi `_options`. Không có cờ `remote` (cờ này làm kiểu TypeScript sinh ra thành giao kiểu khó dùng và cho phép tổ hợp sai).
  - Widget số liệu: `value` là số thô + `format` (`number`, `money`, `percent`), renderer định dạng; chip ("+12,1%", "Cần nhập") là `badge.label` máy chủ viết sẵn.
  - `Rows` chỉ bắt buộc 7 khoá phân trang mà renderer dùng; khoá URL và `links` tuỳ chọn.
  - `_login` thành công trả `204` (như phase 3 và bản Go), renderer gọi `_me` sau đó.
- Bảng lệch Shop ↔ MVP (14/12, lead quyết theo uỷ quyền) thêm: cột `number`, trường `number`, `description` của cột `text`, `display: chips` của lọc `select`, `badge` và nhóm có nhãn của menu, `empty_state` của bảng.

## 4. Mã khung (canopy) (14/12/2026)
- Giữ: tách crate lõi và crate renderer; trait `Renderer` (`ID`, `SCHEMA_VERSION`, `assets()`), nay `assets()` trả `laravel::embed::Embedded` từ `laravel::embed!("dist")` thay `build.rs` + `include_bytes!`; kiểm phiên bản schema của renderer lúc biên dịch.
- Bỏ: `Node` + map thuộc tính tự do (thay bằng enum gắn thẻ), builder theo tên chuỗi và macro `columns!`/`HasColumns` (P2 làm builder cột có kiểu), `plugin.rs`, `async-trait`, `[features]`. `panel.rs`, `resource.rs`, `provider.rs` viết lại ở P2–P3 theo kết quả spike (trait `Resource` có `query(user)`, provider generic theo kiểu người dùng).

## 5. CI (14/12/2026)
- Chỉ chạy trên runner tự host của repo (nhãn `linuxtest`, `tinoleaf-ci`); không runner GitHub-hosted. Thư mục target của cargo nằm trong home của runner, tự xoá khi đĩa còn dưới 50 GB, quá 80 %, hoặc cache quá 40 GB (`.github/actions/ci-cache`).
- **Cổng trước khi công khai** (bắt buộc trước khi repo thành public): gỡ runner tự host, chuyển CI sang cách an toàn, bật duyệt workflow cho người ngoài, quét bí mật cả lịch sử, Sếp đồng ý.

## 6. Bản Go cùng repo (14/12/2026, coordinator chốt)
- Bản Go của Tinoleaf (cho Laravel for Go) nằm trong chính repo này, thư mục `go/`, module `github.com/tinovn/tinoleaf/go`. Dùng chung `schema/v1` (JSON Schema + fixture là hợp đồng gốc) và renderer `dist/`. Làm sau khi schema v1 và renderer chạy với Shop bản Rust; không nằm trong hộp 20 ngày của 0.1.0.

## 7. Builder có kiểu (14/12/2026)
- Builder nhận cột có kiểu của model (`TextColumn::make(Product::name)`), tên cột lấy bằng `Column::name()` công khai của framework (spike S8). Cột của model khác, `MoneyColumn` trên `String`, `Toggle` trên `i64` là lỗi `cargo build`.
- Kiểu giá trị (`value.rs`): `TextValue`, `NumberValue`, `IntegerValue` (tiền lưu số nguyên: VND theo đồng, tiền khác theo đơn vị nhỏ nhất), `BoolValue`, `TemporalValue` (`civil::Date` hiện ngày, `Timestamp` hiện ngày giờ), `DateValue`, `DateTimeValue`; `Option<T>` dùng được ở mọi chỗ `T` dùng được.
- Tiền mặc định `VND`, ngôn ngữ mặc định tiếng Việt, múi giờ mặc định `Asia/Ho_Chi_Minh`.
- Quan hệ `belongs_to` (`.relationship(Category::name)`) chỉ dùng được khi model đích có resource trong panel: lựa chọn và tên hiển thị đọc qua `query(user)` và quyền của resource đích. `Panel::check()` từ chối panel thiếu resource đó, thiếu `access(..)`, đường dẫn hay slug sai, `per_page` ngoài {10, 25, 50, 100}, form khác 1 hoặc 2 cột, cột quan hệ có sắp xếp hay tìm kiếm (0.1.0 chưa hỗ trợ).

## 8. Provider, đăng nhập, quyền vào panel, header (14/12/2026)
- `TinoleafServiceProvider::<R>::new().panel(crate::admin::panel)`; phiên bản schema của renderer kiểm lúc biên dịch. Boot dừng app khi `Panel::check()` lỗi hoặc hai panel dùng cùng kiểu người dùng (0.1.0: một panel cho mỗi kiểu người dùng, vì panel nằm trong container theo kiểu). Hai panel cùng đường dẫn thì router của framework từ chối ngay khi tạo app.
- `_login`: kiểm mật khẩu bằng `Auth::validate` (không giữ phiên), rồi `access` và `login_guard`; bị từ chối thì **không** gọi `logout()`: chưa có phiên nào được giữ, còn `logout()` sẽ đăng xuất luôn phiên sẵn có của app (ví dụ khách đang đăng nhập cửa hàng). Thiếu email hay mật khẩu: lỗi 422 theo trường bằng ngôn ngữ của panel, không tính lần thử.
- Bộ đếm: `laravel::rate_limit::attempt` trên cache mặc định của app, **lấy lượt trước** khi kiểm mật khẩu (nguyên tử): kiểu `check` rồi `hit` sau bcrypt để lọt cả loạt request song song (review P3). Khoá `tinoleaf:{panel}:login:ip:{ip}` (20 lần / 15 phút, IPv6 theo dải `/64`), rồi `…:account-ip:{email chữ thường}|{ip}` (5 lần / 15 phút), rồi `…:account:{email chữ thường}` (50 lần / 60 phút; §13, M2). Đăng nhập đúng xoá hai bộ đếm có tài khoản; lượt theo IP vẫn tính, vì framework 0.3.0 chưa xuất `Bucket::give_back` (20 lần đăng nhập / 15 phút / IP là đủ cho khu quản trị). Cache `discard` → app không khởi động; `memory` → cảnh báo (mỗi tiến trình đếm riêng). App chạy nhiều tiến trình cần cache dùng chung (database hoặc redis).
- Email: tra người dùng bằng email đã cắt khoảng trắng, **giữ hoa thường như gõ** (như trang đăng nhập của app: người dùng lưu `Minh.Anh@…` vẫn đăng nhập được trên SQLite, PostgreSQL); chỉ khoá bộ đếm dùng chữ thường.
- `login_guard` kiểm cả ở mọi request vào panel (cùng `access`), không chỉ lúc `_login`: khoá tài khoản là chặn luôn phiên và cookie ghi nhớ đang có.
- Đã biết, chấp nhận ở 0.1.0: `Auth::validate` băm lại mật khẩu (ghi CSDL) khi mật khẩu đúng mà hash cũ, nên lần đoán đúng chậm hơn một chút, kể cả với người dùng không được vào panel. Bộ đếm theo tài khoản và IP giới hạn số lần dò; muốn bỏ hẳn cần framework có `validate` không băm lại.
- `_me`: `id` là auth id dạng chuỗi, `email` là trường đăng nhập (`LOGIN_FIELD`), `name` là trường `name` của người dùng (không có thì dùng email). Kiểu người dùng cần `Serialize` (model của framework đã có).
- Header bảo mật trên mọi phản hồi dưới đường dẫn panel, kể cả trang khung (`Cache-Control: no-store` cho tất cả, không chỉ JSON). Route ngoài panel giữ header của app.
- `_schema` trang danh sách: `can.create` là quyền tạo; `can.update`, `can.delete` cho biết bảng có action sửa, xoá (xoá hàng loạt) hay không; quyền từng dòng ở `_can` của `_rows`. Lý do: trait `Resource` chỉ có `can_update(user, record)`, `can_delete(user, record)` theo bản ghi, nên ở mức trang không biết được; nút sửa, xoá của từng dòng ẩn theo `_can`, còn xoá hàng loạt báo đúng số bản ghi xoá được. Trang sửa (`{slug}/{key}/edit`) làm ở P4 cùng `_records`, vì cùng cách nạp bản ghi qua `query(user)`.

## 9. Danh sách, CRUD, xoá hàng loạt, lựa chọn (14/12/2026)
- Mọi endpoint đọc, ghi nạp bản ghi qua `R::query(user)`: ngoài phạm vi = `404` như không có. Thứ tự: quyền resource (`view_any`, `create`) → nạp → quyền bản ghi (`view`, `update`, `delete`) → kiểm dữ liệu (`request.validate::<R::CreateInput>()`, spike S10). Người không có quyền ghi không bao giờ thấy `422` và không chạy truy vấn `unique`.
- Khoá bản ghi đọc theo kiểu khoá của model, chỉ nhận đúng chuỗi của khoá (`12`; `012`, `12.0` → `404`), để mỗi bản ghi một URL.
- `_rows`: `sort` chỉ nhận cột `sortable` của model (cột quan hệ không), `filter[x]` chỉ nhận bộ lọc đã khai; giá trị lọc đọc theo kiểu của cột rồi bind (`"3"` cho cột số, `"true"` cho cột bool). `filter` đọc thành map giá trị JSON bất kỳ: framework đổi `filter[x]=` thành null và bỏ **cả** map khi một phần tử không đọc được, nên đọc chặt rồi tự xét (rỗng, null → bỏ qua; không phải chuỗi → `422`). Sắp theo cột khác khoá thì thêm khoá làm thứ tự phụ (phân trang không lặp, không sót). Cột trong SQL luôn kèm tên bảng (`products.name`), để `query(user)` có `join` không làm trùng tên. Tiêu đề quan hệ nạp qua resource đích (`query(user)` của nó, cần `view_any` của nó; không có quyền thì ô trống), một truy vấn cho mỗi cột quan hệ; không dùng `.with()` vì `.with()` bỏ qua phạm vi dòng của resource đích. Phân trang: JSON nguyên của framework (13 khoá, có test khoá).
- Tìm không dấu: chuỗi tìm bỏ dấu trong Rust (bảng 134 chữ + bỏ dấu tổ hợp U+0300–U+036F), cột bỏ dấu bằng `replace()` lồng trong SQL (cả 8 dấu tổ hợp tiếng Việt, cho dữ liệu lưu dạng NFD); chỉ trên SQLite (driver của kết nối của model). Driver khác: `contains` của framework, boot ghi cảnh báo. Tên cột trong SQL thô lấy từ cột có kiểu của model, không từ request; chuỗi tìm luôn bind, `%`, `_`, `\` khớp đúng chữ đó.
- `_options` cho cả bộ lọc quan hệ của bảng (`view_any`) lẫn trường form quan hệ (`create`, hoặc `update` của `record`): renderer gọi `_options` cho bộ lọc không có lựa chọn tĩnh. Thêm `view_any` của resource đích; lựa chọn qua `query(user)` của nó, 50 đầu theo tiêu đề.
- Một model chỉ một resource trong panel (0.1.0): tiêu đề quan hệ và lựa chọn tra resource theo model, `Panel::check()` từ chối model thứ hai.
- Xoá hàng loạt: `ids` 1–100 (trùng tính một lần), một khoá ngoài phạm vi → `404` cả lô; xoá trong một transaction (lỗi giữa chừng thì không xoá gì); xoá bản ghi được phép, báo "Đã xoá 8 trong 10 bản ghi" (`warning`) hoặc "Đã xoá 10 bản ghi" (`success`).
- Trang sửa: nạp qua `query(user)`, cần `view_any` và `view`; `can.update`, `can.delete` theo bản ghi. Tiêu đề: cột đầu của bảng khi là cột `text` của model, không thì nhãn resource kèm khoá.
- Tiền: lưu số nguyên (đồng với VND, đơn vị nhỏ nhất với tiền khác), JSON là số nguyên; `MoneyInput` mặc định `min(0)` (số âm, ví dụ hoàn tiền: `.min(-…)`), renderer định dạng.
- Ghi luôn qua `R::create`, `R::update`, `R::delete` (lệnh sinh mã dùng `create!`, `update!`, `model.delete()` để giữ hook, sự kiện, timestamp). `UpdateInput` dùng `Sometimes<T>` để PATCH thiếu trường thì giữ nguyên; `unique(.., ignore = route("key"))` bỏ qua bản ghi đang sửa (tên tham số route là `key`, đã có test).

## 10. Widget dashboard (14/12/2026)
- `Panel::widget(..)` nhận `StatsWidget` hoặc `TableWidget`, hiện theo thứ tự khai. `can_view` mặc định: ai vào được panel; widget bảng thêm `view_any` của resource. `_schema` trang tổng quan chỉ liệt kê widget người dùng được xem; `_widgets/{id}` kiểm lại y như vậy (`403`).
- `Stat::number|money|percent(nhãn, closure)`: closure nhận `WidgetContext { user, timezone }`, trả `StatValue` (số thô, renderer định dạng). `.trend(12.1)` thành chip "+12,1%" (xanh khi tăng, đỏ khi giảm, xám khi 0) theo ngôn ngữ panel; `.badge(..)` thắng `trend`. Số NaN hoặc vô cực (chia cho 0) không làm hỏng request: widget trả `500`; `trend` không hữu hạn thì không có chip. Closure đọc gì tuỳ app: đếm qua `R::query(&ctx.user)` và chặn bằng `can_view(R::can_view_any)` để người dùng chỉ thấy số của bản ghi mình được xem.
- `TableWidget::<R>::latest(id, n)`: n (1–100) bản ghi mới nhất theo khoá, qua `R::query(user)`, chỉ cột đã khai (chiếu dòng dùng chung với `_rows`, cùng `_can` và tiêu đề quan hệ). Renderer dựng link "Tất cả" từ `resource`.
- Widget lỗi 5xx: `500 {"message": "The widget could not be loaded."}`; lỗi gốc (kèm id widget) đi qua `laravel::report` một lần, vào log và bộ báo lỗi của app, không trả SQL; lỗi 4xx trong closure trả như cũ. Widget khác không bị ảnh hưởng vì mỗi widget một request.
- `Panel::check()`: id widget dạng slug, không trùng; resource của widget bảng (đúng slug và model) phải có trong panel; quan hệ của cột widget kiểm như cột bảng.
- Không cache số liệu ở 0.1.0 (truy vấn chạy mỗi lần mở trang); ghi lộ trình.

## 11. Lệnh cài đặt và sinh mã (14/12/2026)
- Hai lệnh nằm trong crate, provider đăng ký bằng `app.discover(..)`, nên có ngay khi app gọi `TinoleafServiceProvider::<React>::new()` (chưa cần panel). Ghi tệp theo `APP_BASE_PATH`, **không bao giờ ghi đè** (mở bằng `create_new`, kể cả liên kết treo): tệp đã có thì in nội dung định ghi; dòng cần thêm vào `src/lib.rs`, `src/app.rs`, `src/console/mod.rs`, `src/policies/mod.rs`, `src/admin/resources/mod.rs` luôn được in, không sửa tệp của app. Có `rustfmt` thì định dạng trong bộ nhớ trước khi ghi (theo `rustfmt.toml` của app nếu có); chạy `rustfmt` trên tệp sẽ sửa luôn các tệp con của dòng `mod`. Thông báo và chú thích trong mã sinh theo `--lang` (`vi` mặc định, `en`). Lỗi người dùng (tên model, đường dẫn) → mã thoát 1.
- `tinoleaf:install [--path=/admin]`: `src/admin/mod.rs` (panel, `Locale::Vi`, brand = `APP_NAME`), `src/admin/resources/mod.rs`, `src/policies/{admin,mod}.rs`, `src/console/make_tinoleaf_user.rs` (lệnh nằm theo quy ước `src/console/` của starter, không phải `src/commands/`), `tests/admin_panel.rs` (`/_me` → 401).
  - `view_panel` không đọc biến môi trường: `User` có `is_admin: bool` → `user.is_admin`; không có mà có `email_verified_at` thì `ADMIN_EMAILS: &[&str] = &[]` (rỗng = không ai vào); không có cả hai, hoặc không đọc được `User` → `false` + TODO (danh sách email không xác minh: ai đăng ký trước bằng email đó sẽ vào được).
  - `login_guard` đọc `User` bằng `syn`: `is_locked`/`locked_at`, `is_banned`/`banned_at`, `is_blocked`/`blocked_at`, `is_suspended`/`suspended_at`, `is_active`/`is_disabled`/`disabled_at`, `two_factor_secret`/`two_factor_confirmed_at` (từ chối người đã bật 2FA vì 0.1 chưa có bước 2FA), `email_verified_at` (bắt đã xác minh). Trường có nhưng sai kiểu (cờ `Option<bool>`) thì bỏ qua để mã vẫn biên dịch, kèm cảnh báo. Không có trường nào → `true` + TODO + cảnh báo.
  - `make:tinoleaf-user` chỉ sinh khi `User` giống starter (`name`, `email`, `password: PasswordHash`, trường khác có mặc định hoặc tuỳ chọn); khác thì in hướng dẫn.
- `make:tinoleaf-resource Product [--generate]`: `src/admin/resources/product.rs` + `src/policies/product.rs` (5 hàm trả `false` kèm `// TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin`). Input dùng `#[validate(authenticated)]` (policy đã kiểm trước khi kiểm dữ liệu, S10), `UpdateInput` dùng `Sometimes<T>`, `unique(.., ignore = route("key"))` cho `sku`, `email`, `code`, `slug` (in "kiểm lại").
  - Trường nhạy cảm không bao giờ vào input, cột, ô tìm. Tên được tách theo `_`, so từng từ (`encrypted_password`, `is_superuser`, `wallet_balance` đều bị bắt): khoá và mốc thời gian (`id`, `#[key]`, `created_at`, `updated_at`, `deleted_at`); bí mật (`password`, `passwd`, `pwd`, `pin`, `otp`, `token`, `secret`, `key`, `salt`, `hash`, `encrypted`, `credentials`, `recovery`, `factor`…); cấp quyền (`admin`, `superuser`, `staff`, `role`, `permission`, `scope`, `ability`, `access`, `verified`, `locked`, `banned`, `blocked`, `suspended`, `disabled`; `active` khi model là `User`); tiền (`balance`, `credit`, `wallet`, `points`, `salary`, `payout`); dữ liệu cá nhân (`ssn`, `national`, `passport`, `iban`, `bank`, `card`, `cccd`, `cmnd`); `#[serde(skip)]` (thuộc tính serde không đọc được cũng tính là skip). Thà bỏ nhầm: đầu tệp và đầu ra lệnh liệt kê trường đã bỏ kèm lý do. Trường bị bỏ mà bắt buộc (không `Option`, không `#[default]`) thì `create` có TODO và lệnh cảnh báo.
  - Ánh xạ: `String` → `TextInput`/`TextColumn` (`name`, `title`, `label`, `code`, `sku`, `email`, `slug` thì `searchable().sortable()`; `description`, `content`, `body`, `note(s)`, `summary`, `bio`, `address`, `details` → `Textarea`, tối đa 10 000 ký tự, không có cột bảng); `bool` → `Toggle`/`ToggleColumn`; số nguyên `price`, `amount`, `total`, `*_price`, `*_amount`, `*_total`, `*_vnd` → `MoneyInput`/`MoneyColumn`; số khác → `NumberInput`/`NumberColumn`; `Timestamp` → `DateTimePicker`/`DateColumn`; `Date` → `DatePicker`/`DateColumn`; khoá ngoại có `#[belongs_to]` → `Select`/`TextColumn` quan hệ, tiêu đề là cột đầu tiên trong danh sách tên ở trên của model đích, `exists` theo khoá của model đích (`#[key]` hoặc `id`); quan hệ qua `owner_key`, hoặc không đọc được model đích, thì ô nhập thường, không `exists`, kèm "kiểm lại". Lệnh nhắc model đích cần resource trong panel (`Panel::check`). Trường `#[default]` trong input tạo là `Sometimes<T>`: không gửi thì DB tự điền. Kiểu khác (enum, `usize`, `Json`) → bỏ, ghi lý do.
  - Tên model trùng tên mà tệp sinh ra dùng (`Table`, `Form`, `Resource`, `Builder`, `Sometimes`, `Timestamp`, `Date`, `Admin`, `Self` và mọi tên của `tinoleaf::prelude`) → mã thoát 1.
  - Không `--generate`: bảng và form trống, input rỗng, `create`/`update` trả `501` kèm TODO.
  - Đã cắt: dựng từ `schema().columns(table)` khi không đọc được tệp model (lệnh báo lỗi, gợi ý bỏ `--generate`); `snake`/`plural` tự viết (framework không có), số nhiều bất quy tắc (`person`) phải sửa tay.
- Test: đầu ra so với `crates/tinoleaf/tests/generated/` (cập nhật bằng `TINOLEAF_BLESS=1`), chạy lại không đổi tệp nào, và `tests/generated_code.rs` biên dịch chính các tệp đó với model Shop rồi `Panel::check()`. Kiểm trên bản chép `examples/shop` (`cargo check`, `_rows` 403 khi policy chưa sửa) làm ở P7 khi app Shop có đủ model.

## 12. App mẫu Shop (14/12/2026)
- `examples/shop`: bản chép starter `laravel/rust` 0.x (giữ Inertia, trang Welcome, `/api/version`), thành viên workspace, `publish = false`, SQLite (`database-sqlite`). Thêm vào app: dòng provider trong `src/app.rs`, `src/admin/`, `src/policies/`, lệnh `make:tinoleaf-user` và `shop:demo-users`, model + migration + seeder `Category`, `Product`, `Customer`, `Order`, cột `users.is_admin`. Test `cargo test -p shop` chạy trong `cargo test --workspace` của CI.
- Resource sinh bằng `make:tinoleaf-resource <Model> --generate` rồi sửa tay theo bảng lệch đã duyệt (`gap-shop-mvp.md` của plan tds-03); policy sinh ra trả `false`, sửa thành `user.is_admin` cho cả năm quyền; mọi endpoint có test với người quản trị (200, kiểm theo `schema/v1`), người dùng thường (đăng nhập qua `_login` ra cùng `422` như sai mật khẩu; `acting_as` ra `403`) và khách (`401`), kèm header bảo mật.
- Dữ liệu mẫu cố định (không ngẫu nhiên): 6 danh mục, 60 sản phẩm, 150 khách (`@example.vn`, số điện thoại che giữa `09XX *** XXX`), 300 đơn, đơn mới nhất `10482` đặt 34 phút trước lúc chạy seeder. Seeder chạy dưới 1 giây trên SQLite.
- Tổng quan: 4 số (doanh thu tháng, đơn hàng, khách mới, sắp hết hàng) và 5 đơn mới nhất. Tháng tính theo múi giờ của panel (`Asia/Ho_Chi_Minh`): 00:30 ngày 1 giờ Việt Nam thuộc tháng mới. So sánh với **cùng kỳ tháng trước** (ngày 14 so với 14 ngày đầu tháng trước, ngày 31/3 so với cả tháng 2), không với cả tháng trước: so cả tháng thì giữa tháng luôn ra khoảng −50%. Doanh thu chỉ tính đơn `new`, `ship`, `paid`; sắp hết hàng là tồn kho dưới 10.
- Menu hai nhóm "Bán hàng" (Đơn hàng, Khách hàng) và "Hàng hoá" (Sản phẩm, Danh mục); cạnh "Đơn hàng" là số đơn chờ xử lý (`navigation_badge`).
- `scripts/run-shop-e2e.sh <cổng>`: SQLite mới trong thư mục tạm (xoá khi dừng), `APP_KEY` mới mỗi lần, `migrate:fresh --seed`, `shop:demo-users` (`admin@example.com`, `admin2@example.com` vào được panel; `user@example.com` không; cùng mật khẩu từ `SHOP_ADMIN_PASSWORD`, ít nhất 12 ký tự; lệnh chỉ chạy ở `local`/`testing`), máy chủ nghe `127.0.0.1:<cổng>`. Đã thử: lên trong khoảng 40 giây kể cả dựng, `/admin/_me` khách `401` đủ header, `user@` `422`, `admin2@` `204`, widget và `_rows` `200`.
- Dấu đoạn mã cho trang tài liệu: `provider-registration`, `panel`, `admin-policy`, `product-resource`, `product-policy`, `dashboard-widgets`, `products-test`. Đổi id phải báo phiên làm site.
- Lệch so với bảng lệch đã duyệt, **lead quyết theo uỷ quyền**:
  | Dòng | Bảng lệch | Shop 0.1.0 | Lý do |
  |---|---|---|---|
  | 7, 13 | SKU ở dòng phụ của cột "Sản phẩm"; tìm theo tên hoặc SKU | SKU là cột riêng, chữ đơn cách, ẩn dưới màn `md` | Ô tìm chỉ tìm trên cột khai `searchable`; dòng phụ không tìm được. Giữ được tìm theo SKU |
  | 22 | Danh mục: cột số sản phẩm (máy chủ đếm), "Hiện" | Chỉ tên và đường dẫn | Crate chưa có cột tổng hợp qua quan hệ; `Category` theo plan không có `is_visible` |
  | 23 | "3 món" ở dòng phụ cột "Đơn" | Cột số "Số món" có đơn vị "món", ẩn dưới `md` | Dòng phụ lấy nguyên giá trị cột, không có đơn vị |
  | 28 | Khách: "Số đơn", "Đã chi", "Đơn gần nhất" | Không có | Cột tổng hợp qua quan hệ (đếm, cộng, lớn nhất) để 0.2.0, cùng nhóm cột tính toán của dòng 10 |
  | 18 | "Mở bán từ" của sản phẩm | Không có | `Product` theo plan không có trường này |
  Danh mục xoá khi còn sản phẩm trả `409` kèm số sản phẩm (khoá ngoại `restrict`); đường dẫn danh mục chỉ nhận chữ thường ASCII, số và gạch ngang.

## 13. Review độc lập trước 0.1.0 (14/12/2026)
Báo cáo đầy đủ nằm trong hồ sơ của plan (`review-p8-rust.md`): 0 Critical, 1 High, 2 Medium, 12 Low.
- **Đã sửa:**
  - **H1, ghi ra ngoài phạm vi.** Giá trị của ô chọn quan hệ khi tạo hay sửa phải là bản ghi người dùng được liệt kê ở resource đích (`view_any` + `query(user)` của nó, đúng những gì `_options` đưa ra); không thì `422` trên trường đó ("Lựa chọn này không có trong danh sách."). `exists(..)` trong input chỉ kiểm cả bảng nên không đủ. Sau khi ghi, bản ghi phải còn trong `query(user)` (ví dụ không đổi được cột chủ sở hữu sang người khác); không thì `403` và quay lui, vì ghi chạy trong transaction trên kết nối của model.
  - **L1.** `_records` GET và trang sửa kiểm `view_any` trước khi đọc, nên người không được liệt kê không dò được khoá nào có thật.
  - **L2.** Xoá hàng loạt chạy transaction trên kết nối của model, không phải kết nối mặc định.
  - **L3.** Tìm kiếm không còn `assert!`: tên không phải định danh thường thì trả lỗi, không panic; `Panel::check()` từ chối cột `searchable` có tên như vậy.
  - **L6.** `navigation_badge` lỗi thì báo qua `laravel::report` và bỏ số, không làm hỏng `_schema` của mọi trang.
  - **L8.** Lọc trường nhạy cảm tách cả chữ hoa (`isAdmin`), so thêm gốc trong một từ (`superadmin`, `apikey`, `authtoken`, `passcode`, `twofactor`), thêm `owner`, `cvv`, `cvc`.
  - **L9.** Header bảo mật có cả trên `405`: middleware header đặt thêm ở tầng toàn cục (`http-contract.md` §7).
  - **L10a.** `make:tinoleaf-user` cắt khoảng trắng email, đòi có `@`, mật khẩu ít nhất 12 ký tự.
  - **L11.** Widget số liệu của Shop chỉ hiện cho người liệt kê được cả đơn, khách và sản phẩm.
  - **L12.** Doc của `can_view`: chỉ chặn mở một bản ghi; muốn ẩn khỏi danh sách thì lọc trong `query(user)`.
- **Lead quyết theo uỷ quyền, giữ ở 0.1.0:**
  - **M2, khoá tài khoản từ xa (coordinator quyết theo uỷ quyền của Sếp, 14/12/2026; đã đổi).** Bộ đếm 5 lần / 15 phút giờ theo email **và** IP, như starter kit của Laravel (Breeze, Fortify) và Filament: người trong cộng đồng Laravel quen hành vi này, và người lạ chỉ biết email không giữ được tài khoản quản trị ở `429`. Thêm trần rộng 50 lần / 60 phút theo email trên mọi IP, để dò mật khẩu rải qua nhiều địa chỉ vẫn bị chặn; một người gõ sai không chạm tới mức đó. Bộ đếm theo IP (20 lần / 15 phút) giữ nguyên. Test: `someone_elsewhere_cannot_lock_an_account_out`, `fifty_failures_of_an_account_from_anywhere_in_an_hour_get_429`.
  - **M1.** MySQL chưa hỗ trợ ở 0.1.0. Trước khi hỗ trợ: khoá bộ đếm phải gộp chữ như collation của CSDL (NFKC, bỏ dấu, chữ thường), không thì `ádmin@` và `admin@` có hai bộ đếm.
  - **L4.** Tìm không dấu chỉ gộp chữ tiếng Việt; chữ có dấu của ngôn ngữ khác (`Ö`, `İ`) có thể không khớp. Để sau.
  - **L5.** Số tiền và số nguyên trên 2^53 − 1 không bị chặn ở input; trình duyệt làm tròn. Tiền VND thực tế nhỏ hơn rất nhiều; thêm trần ở 0.2.0.
  - **L7.** Kiểm cache lúc khởi động chỉ xét store cấp trên, không xét store con của `Failover` hay store `Custom`.
  - **L10b.** Đường `ADMIN_EMAILS` của `tinoleaf:install` dựa vào việc app xoá `email_verified_at` khi người dùng đổi email.

## 14. Bản Go: kết quả spike và API (14/12/2026)
Spike ngày 1 trên `go.laravel.com v0.3.0` (8/8 ca đạt, chi tiết ở plan tds-08 `reports/spike-go.md`):
- **Tìm không dấu SQLite:** `modernc.org/sqlite` `RegisterDeterministicScalarFunction` chạy với driver `go.laravel.com/db/sqlite` và `laraveltest.RefreshDatabase`. Gói con `go/sqlitefold` đăng ký `tinoleaf_fold`; lõi không import `modernc.org/sqlite`, không có hàm thì dùng `replace()` lồng như Rust.
- **Nhóm route panel:** `route.Prefix(path).Without(inertia.Middleware{}).JSON()` bỏ được Inertia app thêm sau package. Header bảo mật: prepend vào `m.Web` (có trên 401, 403 CSRF, 404, 422, 429) và `m.Global` (có trên 405), lọc theo `{path}`.
- **Con trỏ trường → cột:** `db.Fields` của framework (cùng luật tên cột với `model`), so địa chỉ con trỏ với prototype `new(M)`; không `unsafe`, không tự viết luật snake.
- **Đăng nhập:** `auth.Validate` (không phiên) → kiểm `Access` + `LoginGuard` → `auth.Login(r, user, remember)` (đổi id phiên, `remember_web` chỉ khi nhớ). Bộ đếm: `rate.Attempt` lấy lượt nguyên tử như `rate_limit::attempt`; store đọc từ `config.Cache.Store` (`discard` → dừng app, `memory` → cảnh báo). `Retry-After` theo GCRA của framework: hợp đồng chỉ đòi có header.
- **Khoá bản ghi:** khoá `int` đọc bằng `ParseInt` và phải bằng đúng `FormatInt` (`012`, `12.0`, `+12` → 404); khoá `string` giữ nguyên.

API Go (tương ứng Rust, theo idiom Go/Halogen):
- `tinoleaf.New(panels...)` vào `laravel.Options.Packages`; `tinoleaf.NewPanel[User]("admin").Access(ability).LoginGuard(fn).Brand(..).Resource(..)`.
- `&tinoleaf.Resource[M, U]{Slug, Icon, Label, PluralLabel, Table: func(p *M) *tinoleaf.Table, Form: func(p *M) *tinoleaf.Form, Query, CanViewAny, CanView, CanCreate, CanUpdate, CanDelete, Create: tinoleaf.CreateWith(fn), Update: tinoleaf.UpdateWith(fn), Delete, NavigationBadge}`. Policy là `auth.Ability[U]` (bản ghi: `func(*M) auth.Ability[U]`) như policy của Laravel Go; thiếu `Query` hoặc một trong 5 policy → `laravel.New` lỗi. `Delete` nil = `model.Delete`.
- Builder: `tinoleaf.NewTextColumn(&p.Name)`, `NewMoneyColumn` chỉ nhận trường số nguyên, `NewToggleColumn` chỉ `bool`, `NewDateColumn` chọn `date`/`datetime` theo kiểu (`date.Date` / `time.Time`); sai kiểu không biên dịch. Quan hệ: `.Relationship(func(c *Category) *string { return &c.Name })` (method generic của Go 1.27).
- Thông báo lỗi khởi động bằng tiếng Anh như bản Rust (cho lập trình viên); chữ giao diện vẫn tiếng Việt.
