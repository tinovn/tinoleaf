---
title: Lệnh dòng lệnh
navTitle: Lệnh dòng lệnh
description: Tra cứu chi tiết tinoleaf:install, make:tinoleaf-resource và make:tinoleaf-user trong Rust, kèm bảng ánh xạ kiểu trường và từ khoá nhạy cảm.
order: 121
---

Tinoleaf tự đăng ký hai lệnh sinh mã ngay khi ứng dụng gắn `TinoleafServiceProvider::<React>::new()`, và `tinoleaf:install` sinh thêm lệnh thứ ba (`make:tinoleaf-user`) vào mã nguồn ứng dụng. Mọi tệp đều mở bằng `create_new` (tuyệt đối không ghi đè tệp cũ) và định dạng sẵn qua `rustfmt`.

## `tinoleaf:install` {#install}

```sh
cargo run -- tinoleaf:install --path /admin --lang vi
```

- `--path` (mặc định `/admin`): đường dẫn gắn panel (chữ thường ASCII, số, `-`, `_`).
- `--lang` (mặc định `vi`, hoặc `en`): ngôn ngữ thông báo CLI và chú thích trong mã sinh.
- Sinh `src/admin/mod.rs`, `src/admin/resources/mod.rs`, `src/policies/admin.rs`, `src/policies/mod.rs`, `src/console/make_tinoleaf_user.rs` (khi `User` khớp mẫu khởi tạo) và `tests/admin_panel.rs`.

## `make:tinoleaf-resource` {#make-resource}

```sh
cargo run -- make:tinoleaf-resource Product --generate --lang vi
```

Sinh `src/admin/resources/<model>.rs` và `src/policies/<model>.rs` (cả năm hàm quyền đều trả `false`). Khi bật `--generate`, lệnh đọc `src/models/<model>.rs` bằng `syn` và ánh xạ trường như sau:

| Kiểu / tên trường trên model | Cột trên bảng | Trường trên form và luật kiểm tra |
| --- | --- | --- |
| `String` (`name`, `title`, `label`, `code`, `sku`, `email`, `slug`) | `TextColumn` (`.searchable().sortable()`) | `TextInput` (thêm `unique` cho `sku`, `email`, `code`, `slug`) |
| `String` (`description`, `content`, `body`, `note`, `notes`, `summary`, `bio`, `address`, `details`) | Không đưa lên bảng | `Textarea` (`max_length(10_000)`) |
| `String` khác | `TextColumn` | `TextInput` (`max_length(255)`) |
| Số nguyên (`price`, `amount`, `total`, `*_price`, `*_amount`, `*_total`, `*_vnd`) | `MoneyColumn` | `MoneyInput` (`min_value(0)`) |
| Số khác (`i32`, `i64`, `f64`…) | `NumberColumn` | `NumberInput` |
| `bool` | `ToggleColumn` | `Toggle` |
| `civil::Date` / `Timestamp` | `DateColumn` | `DatePicker` / `DateTimePicker` |
| Khoá ngoại có `#[belongs_to]` | `TextColumn` (`.relationship(..)`) | `Select` (`.relationship(..)`, `exists(..)`) |

## Danh sách trường nhạy cảm luôn bị loại trừ {#truong-nhay-cam}

Tên trường được tách từ theo cả `_` lẫn chữ hoa (`camelCase`) nên các tên ghép như `isAdmin`, `superadmin`, `accessToken` hay `wallet_balance` đều tự động bị loại:

| Nhóm | Từ khoá và thuộc tính bị bỏ qua |
| --- | --- |
| Thông tin xác thực & bí mật | `password`, `passwd`, `pwd`, `pin`, `otp`, `token`, `secret`, `key`, `salt`, `hash`, `encrypted`, `credentials`, `recovery`, `factor`, `apikey`, `authtoken`, `passcode`, `twofactor` |
| Quyền hạn & trạng thái tài khoản | `admin`, `superuser`, `superadmin`, `staff`, `role`, `permission`, `scope`, `ability`, `access`, `owner`, `verified`, `locked`, `banned`, `blocked`, `suspended`, `disabled` (thêm `active` trên `User`) |
| Số dư tiền của người dùng | `balance`, `credit`, `wallet`, `points`, `salary`, `payout` |
| Định danh cá nhân & thẻ | `ssn`, `national`, `passport`, `iban`, `bank`, `card`, `cvv`, `cvc`, `cccd`, `cmnd` |
| Trường do ứng dụng quản lý | `id`, `#[key]`, `created_at`, `updated_at`, `deleted_at`, `#[serde(skip)]`, kiểu chưa hỗ trợ tự động (enum, `usize`, `Json`) |

Model có tên trùng với các định danh đã import sẵn trong tệp sinh (`Panel`, `Resource`, `Table`, `Form`, `Section`, `Admin`, `Builder`, `Sometimes` hoặc tên trong `tinoleaf::prelude`) sẽ thoát với mã `1` để lập trình viên viết tay rõ ràng.

## `make:tinoleaf-user` {#make-user}

```sh
cargo run -- make:tinoleaf-user
```

Lệnh tương tác sinh tại `src/console/make_tinoleaf_user.rs`; hỏi tên, email (bắt buộc có `@`, tự cắt khoảng trắng) và mật khẩu (tối thiểu 12 ký tự) để tạo tài khoản quản trị đã xác minh email.

:::cards
- resources/creating-resources | Tạo resource | Quy trình sinh mã và đăng ký resource vào panel.
- access/sign-in-and-sessions | Đăng nhập và giới hạn thử | Cách `AdminPolicy` và `make:tinoleaf-user` phối hợp.
:::
