---
title: Cài đặt
navTitle: Cài đặt
description: Thêm crate tinoleaf và tinoleaf-react vào ứng dụng Laravel for Rust, đăng ký service provider và mở /admin.
order: 11
---

> [!NOTE]
> Bắt đầu từ một ứng dụng tạo bằng bộ khởi tạo Laravel for Rust `0.3`, đã cấu hình cơ sở dữ liệu SQLite, PostgreSQL hoặc MySQL và chạy xong migration.

## Xem demo trực tuyến {#xem-demo}

Thử trực tiếp hai bản mẫu Shop trước khi cài: máy chủ Rust và Go phát cùng JSON `schema/v1` và nhúng chung một bộ hiển thị React.

:::demo

## Yêu cầu hệ thống {#yeu-cau}

| Thành phần | Phiên bản | Ghi chú |
| --- | --- | --- |
| `laravel-rust` | `>= 0.3.0, < 0.4` | Bộ khởi tạo có sẵn model `User` và session guard; Tinoleaf tự cung cấp trang đăng nhập cho panel |
| Rust | `1.99+` | Edition 2024; cần `rustfmt` để định dạng mã sinh từ lệnh CLI |
| Cơ sở dữ liệu | SQLite, PostgreSQL, MySQL / MariaDB | Tìm kiếm tiếng Việt không dấu chạy sẵn trên cả ba hệ cơ sở dữ liệu |
| Trình duyệt | ES2022 | Chrome, Edge, Firefox và Safari phiên bản hiện tại |

## Thêm hai crate Tinoleaf {#them-tinoleaf}

Kho mã nguồn `https://github.com/tinovn/tinoleaf` đã mở công khai theo giấy phép MIT. Thêm `tinoleaf` và `tinoleaf-react` ở thẻ `v0.2.13`:

```sh
cargo add --git https://github.com/tinovn/tinoleaf --tag v0.2.13 tinoleaf tinoleaf-react
```

`tinoleaf` chứa các builder có kiểu, endpoint HTTP, bộ tìm kiếm tiếng Việt không dấu và lệnh sinh mã. `tinoleaf-react` nhúng gói giao diện React dựng sẵn vào tệp thực thi qua `laravel::embed!("dist")`. Luôn giữ hai crate ở cùng một thẻ phiên bản vì `TinoleafServiceProvider` kiểm tra khớp `SCHEMA_VERSION` ngay lúc biên dịch.

`tinoleaf` chỉ bật tính năng `database` của `laravel-rust`; ứng dụng của bạn tự chọn tính năng driver cơ sở dữ liệu (`database-sqlite`, `database-postgres` hoặc `database-mysql`) trong `Cargo.toml`.

## Đăng ký service provider {#dang-ky-provider}

Trong `src/app.rs`, đăng ký `TinoleafServiceProvider::<React>`. Ở lần chạy đầu tiên—trước khi lệnh `tinoleaf:install` tạo `src/admin/mod.rs`—tạm bỏ `.panel(crate::admin::panel)` để chạy được lệnh CLI, sau đó gắn `.panel(crate::admin::panel)` vào như lệnh in hướng dẫn:

```rust file="src/app.rs" check="TinoleafServiceProvider,React"
use tinoleaf::TinoleafServiceProvider;
use tinoleaf_react::React;
```

{{snippet:provider-registration}}

## Khởi tạo khung panel {#cai-panel}

Chạy `tinoleaf:install` để sinh tệp khai báo panel, policy truy cập, lệnh tạo người dùng quản trị và bài test khởi đầu:

```sh
cargo run -- tinoleaf:install
```

Lệnh tạo các tệp mới mà không bao giờ ghi đè tệp đã có:

- `src/admin/mod.rs` và `src/admin/resources/mod.rs`
- `src/policies/admin.rs` và `src/policies/mod.rs`
- `src/console/make_tinoleaf_user.rs` (khi model `User` khớp cấu trúc của bộ khởi tạo)
- `tests/admin_panel.rs`

Dán các dòng `pub mod admin;`, `pub mod policies;`, `mod make_tinoleaf_user;` và `.panel(crate::admin::panel)` mà lệnh in ra vào `src/lib.rs`, `src/console/mod.rs` và `src/app.rs`. Dùng `--path /duong-dan` để đổi tiền tố URL (mặc định `/admin`) hoặc `--lang en` để sinh chú thích tiếng Anh.

## Chọn ai được vào panel {#chon-ai-duoc-vao}

Panel gọi `access` và `login_guard` cả lúc đăng nhập lẫn trên mọi request sau đó. Trong ứng dụng mẫu Shop, chỉ tài khoản quản trị đã xác minh email mới được phép truy cập:

{{snippet:admin-policy}}

> [!WARNING]
> Nếu model `User` không có trường `is_admin: bool`, policy sinh ra chỉ cho phép các email đã xác minh nằm trong mảng `ADMIN_EMAILS: &[&str] = &[]` (hoặc trả `false`). Khi chưa sửa `src/policies/admin.rs`, không ai đăng nhập được vào panel.

## Tạo người dùng quản trị và đăng nhập {#tao-nguoi-dung-va-dang-nhap}

```sh
cargo run -- make:tinoleaf-user
cargo run
```

Lệnh `make:tinoleaf-user` hỏi tên, địa chỉ email và mật khẩu tối thiểu 12 ký tự. Mở `/admin` trên trình duyệt để đăng nhập và vào bảng điều khiển.

## Bảng migration tuỳ chọn {#bang-migration-tuy-chon}

Khi bật thông báo cơ sở dữ liệu (`.database_notifications()`), xác thực hai bước (`Profile::two_factor`), lưu tuỳ chỉnh bảng theo người dùng (`.table_preferences()`) hoặc góc nhìn lối tắt đã lưu (`.saved_views(..)`), tạo migration gọi helper tương ứng của Tinoleaf: `tinoleaf::notifications::create_table(tx)`, `tinoleaf::two_factor::create_table(tx)`, `tinoleaf::table_preferences::create_table(tx)` (bảng `tinoleaf_table_preferences`) và `tinoleaf::saved_views::create_table(tx)` (bảng `tinoleaf_saved_views`).

## Xử lý khi ứng dụng báo lỗi lúc khởi động {#xu-ly-loi-khoi-dong}

- **Ứng dụng dừng vì lỗi `Panel::check`:** Tinoleaf kiểm tra toàn bộ khai báo panel lúc khởi động và nêu rõ cách sửa (thiếu `.access(..)`, trùng slug hoặc model giữa hai resource, quan hệ trỏ tới model chưa đăng ký resource, hoặc `CACHE_STORE=discard`).
- **Lỗi biên dịch ở `SCHEMA_VERSION`:** hai crate `tinoleaf` và `tinoleaf-react` đang trỏ khác tag. Đặt cả hai cùng `tag = "v0.2.13"` rồi chạy `cargo update -p tinoleaf -p tinoleaf-react`.

:::cards
- getting-started/quickstart | Bắt đầu nhanh | Sinh và tuỳ chỉnh `ProductResource` đầu tiên.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Cấu hình PostgreSQL hoặc MySQL và đánh chỉ mục tìm kiếm tiếng Việt không dấu.
- panels/boot-checks | Kiểm tra lúc khởi động | Danh sách đầy đủ các quy tắc `Panel::check` rà soát khi mở ứng dụng.
:::
