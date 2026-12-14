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
- Bộ đếm: `laravel::rate_limit::attempt` trên cache mặc định của app, **lấy lượt trước** khi kiểm mật khẩu (nguyên tử): kiểu `check` rồi `hit` sau bcrypt để lọt cả loạt request song song (review P3). Khoá `tinoleaf:{panel}:login:ip:{ip}` (20 lần / 15 phút, IPv6 theo dải `/64`) rồi `…:account:{email chữ thường}` (5 lần / 15 phút). Đăng nhập đúng xoá bộ đếm tài khoản; lượt theo IP vẫn tính, vì framework 0.3.0 chưa xuất `Bucket::give_back` (20 lần đăng nhập / 15 phút / IP là đủ cho khu quản trị). Cache `discard` → app không khởi động; `memory` → cảnh báo (mỗi tiến trình đếm riêng). App chạy nhiều tiến trình cần cache dùng chung (database hoặc redis).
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
- Hai lệnh nằm trong crate, provider đăng ký bằng `app.discover(..)`, nên có ngay khi app gọi `TinoleafServiceProvider::<React>::new()` (chưa cần panel). Ghi tệp theo `APP_BASE_PATH`, **không bao giờ ghi đè**: tệp đã có thì in nội dung định ghi; dòng cần thêm vào `src/lib.rs`, `src/app.rs`, `src/console/mod.rs`, `src/policies/mod.rs`, `src/admin/resources/mod.rs` luôn được in, không sửa tệp của app. Có `rustfmt` thì chạy trên tệp mới ghi. Thông báo và chú thích trong mã sinh theo `--lang` (`vi` mặc định, `en`). Lỗi người dùng (tên model, đường dẫn) → mã thoát 1.
- `tinoleaf:install [--path=/admin]`: `src/admin/mod.rs` (panel, `Locale::Vi`, brand = `APP_NAME`), `src/admin/resources/mod.rs`, `src/policies/{admin,mod}.rs`, `src/console/make_tinoleaf_user.rs` (lệnh nằm theo quy ước `src/console/` của starter, không phải `src/commands/`), `tests/admin_panel.rs` (`/_me` → 401).
  - `view_panel` không đọc biến môi trường: `User` có `is_admin: bool` → `user.is_admin`; không có thì `ADMIN_EMAILS: &[&str] = &[]` (rỗng = không ai vào); không đọc được `User` → `false` + TODO.
  - `login_guard` đọc `User` bằng `syn`: `is_locked`/`locked_at`, `is_banned`/`banned_at`, `is_active`/`disabled_at`, `two_factor_secret`/`two_factor_confirmed_at` (từ chối người đã bật 2FA vì 0.1 chưa có bước 2FA), `email_verified_at` (bắt đã xác minh). Trường có nhưng sai kiểu (cờ `Option<bool>`) thì bỏ qua để mã vẫn biên dịch. Không có trường nào → `true` + TODO + cảnh báo.
  - `make:tinoleaf-user` chỉ sinh khi `User` giống starter (`name`, `email`, `password: PasswordHash`, trường khác có mặc định hoặc tuỳ chọn); khác thì in hướng dẫn.
- `make:tinoleaf-resource Product [--generate]`: `src/admin/resources/product.rs` + `src/policies/product.rs` (5 hàm trả `false` kèm `// TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin`). Input dùng `#[validate(authenticated)]` (policy đã kiểm trước khi kiểm dữ liệu, S10), `UpdateInput` dùng `Sometimes<T>`, `unique(.., ignore = route("key"))` cho `sku`, `email`, `code`, `slug` (in "kiểm lại").
  - Trường nhạy cảm không bao giờ vào input, cột, ô tìm: `id`, `created_at`, `updated_at`, `deleted_at`, `password*`, `*token*`, `*secret*`, `api_key*`, `*_hash`, `two_factor_*`, `is_admin`, `admin`, `role*`, `*_role`, `permissions`, `*_verified_at`, `balance`, `credit*`, `#[serde(skip)]`. Đầu tệp và đầu ra lệnh liệt kê trường đã bỏ kèm lý do.
  - Ánh xạ: `String` → `TextInput`/`TextColumn` (`name`, `title`, `label`, `code`, `sku`, `email`, `slug` thì `searchable().sortable()`); `bool` → `Toggle`/`ToggleColumn`; số nguyên `price`, `amount`, `total`, `*_vnd` → `MoneyInput`/`MoneyColumn`; số khác → `NumberInput`/`NumberColumn`; `Timestamp` → `DateTimePicker`/`DateColumn`; `Date` → `DatePicker`/`DateColumn`; khoá ngoại có `#[belongs_to]` → `Select`/`TextColumn` quan hệ, tiêu đề là cột đầu tiên trong danh sách tên ở trên của model đích (không có thì ô số + "kiểm lại"). Kiểu khác (enum, `usize`, `Json`) → bỏ, ghi lý do.
  - Không `--generate`: bảng và form trống, input rỗng, `create`/`update` trả `501` kèm TODO.
  - Đã cắt: dựng từ `schema().columns(table)` khi không đọc được tệp model (lệnh báo lỗi, gợi ý bỏ `--generate`).
- Test: đầu ra so với `crates/tinoleaf/tests/generated/` (cập nhật bằng `TINOLEAF_BLESS=1`), chạy lại không đổi tệp nào, và `tests/generated_code.rs` biên dịch chính các tệp đó với model Shop rồi `Panel::check()`. Kiểm trên bản chép `examples/shop` (`cargo check`, `_rows` 403 khi policy chưa sửa) làm ở P7 khi app Shop có đủ model.
