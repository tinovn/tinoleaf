---
title: Lệnh Artisan
navTitle: Lệnh Artisan
description: Tra cứu chi tiết 6 lệnh Artisan của Tinoleaf PHP (tinoleaf:install, make:tinoleaf-resource, make:tinoleaf-user, tinoleaf:check, tinoleaf:reset-2fa, tinoleaf:prune-uploads).
order: 121
---

`TinoleafServiceProvider` tự đăng ký bộ lệnh Artisan của Tinoleaf khi ứng dụng chạy trên CLI. Mọi lệnh sinh mã tuyệt đối không ghi đè tệp đã có sẵn.

## `php artisan tinoleaf:install` {#install}

```sh
php artisan tinoleaf:install --path=/admin --lang=vi
```

- `--id` (mặc định `admin`): mã định danh của panel.
- `--path` (mặc định `/admin`): đường dẫn gắn panel (chữ thường ASCII, số, `-`, `_`).
- `--lang` (mặc định `vi`, hoặc `en`): ngôn ngữ thông báo và chú thích trong mã sinh.
- Sinh `app/Providers/AdminPanelProvider.php`, `app/Policies/AdminPanelPolicy.php` và `tests/Feature/Tinoleaf/AdminPanelTest.php`, rồi in dòng cần thêm vào `bootstrap/providers.php`.

## `php artisan make:tinoleaf-resource` {#make-resource}

```sh
php artisan make:tinoleaf-resource Product --generate --lang=vi --panel=admin
```

Sinh `app/Tinoleaf/Admin/Resources/<Model>Resource.php` và `app/Policies/<Model>Policy.php` (mọi phương thức Policy đều trả `false`). Khi bật `--generate`, lệnh đọc lược đồ bảng CSDL và `$casts` của Eloquent model để ánh xạ:

| Kiểu / tên cột trên model | Cột trên bảng | Trường trên form và luật `Validator` |
| --- | --- | --- |
| Chuỗi (`name`, `title`, `label`, `code`, `sku`, `email`, `slug`) | `TextColumn` (`searchable()->sortable()`) | `TextInput` (thêm `Rule::unique` cho `sku`, `email`, `code`, `slug`) |
| Văn bản dài (`description`, `content`, `body`, `note`, `notes`, `summary`, `bio`, `address`, `details`) | Không đưa lên bảng | `Textarea` (`max:10000`) |
| Chuỗi khác | `TextColumn` | `TextInput` (`max:255`) |
| Số nguyên tiền (`price`, `amount`, `total`, `*_price`, `*_amount`, `*_total`, `*_vnd`) | `MoneyColumn` | `MoneyInput` (`min:0`) |
| Số khác (`integer`, `decimal`, `float`) | `NumberColumn` | `NumberInput` |
| `boolean` | `ToggleColumn` | `Toggle` |
| `date` / `datetime` | `DateColumn` | `DatePicker` / `DateTimePicker` |
| Khoá ngoại `*_id` có quan hệ `BelongsTo` | `TextColumn::make(...)->relationship(...)` | `Select::make(...)->relationship(...)` + `Rule::exists` |

Nếu model dùng trait `SoftDeletes`, lệnh tự thêm `restoreAction()`, `forceDeleteAction()`, `bulkRestoreAction()`, `bulkForceDeleteAction()` cùng phương thức `restore()` và `forceDelete()` (trả `false`) trong Policy.

## Danh sách cột nhạy cảm luôn bị loại trừ {#truong-nhay-cam}

| Nhóm | Từ khoá và cột bị bỏ qua |
| --- | --- |
| Thông tin xác thực & bí mật | `password`, `passwd`, `pwd`, `pin`, `otp`, `token`, `secret`, `key`, `salt`, `hash`, `encrypted`, `credentials`, `recovery`, `factor`, `api_key`, `auth_token`, `passcode`, `two_factor` |
| Quyền hạn & trạng thái tài khoản | `admin`, `superuser`, `superadmin`, `staff`, `role`, `permission`, `scope`, `ability`, `access`, `owner`, `verified`, `locked`, `banned`, `blocked`, `suspended`, `disabled` |
| Số dư tiền của người dùng | `balance`, `credit`, `wallet`, `points`, `salary`, `payout` |
| Định danh cá nhân & thẻ | `ssn`, `national`, `passport`, `iban`, `bank`, `card`, `cvv`, `cvc`, `cccd`, `cmnd` |
| Cột do ứng dụng quản lý | `id`, khoá chính, `created_at`, `updated_at`, `deleted_at`, mọi cột trong `$hidden` |

## `php artisan make:tinoleaf-user` {#make-user}

```sh
php artisan make:tinoleaf-user
```

Lệnh tương tác hỏi tên, email hợp lệ và mật khẩu tối thiểu 12 ký tự, băm bằng `Hash::make()`, đặt `is_admin = true` và `email_verified_at` rồi tạo tài khoản quản trị.

## `php artisan tinoleaf:check` {#check}

```sh
php artisan tinoleaf:check
```

Chạy `Tinoleaf::check()` trên mọi `PanelProvider` đã đăng ký **và** kết nối CSDL để xác minh toàn bộ tên cột chuỗi khai báo trong `table()`, `form()`, `infolist()`, `globallySearchableColumns()` và `relations()` đều khớp cột thật trên bảng Eloquent. Trả mã thoát khác `0` khi có lỗi — khuyến nghị chạy trong CI/CD.

## `php artisan tinoleaf:reset-2fa` và `php artisan tinoleaf:prune-uploads` {#van-hanh}

```sh
# Tắt xác thực hai bước cho tài khoản bị mất cả điện thoại lẫn mã khôi phục:
php artisan tinoleaf:reset-2fa admin@example.com

# Dọn tệp tải lên trung gian quá hạn chưa gắn vào bản ghi:
php artisan tinoleaf:prune-uploads
```

:::cards
- resources/creating-resources | Tạo resource | Quy trình sinh mã và đăng ký resource vào `PanelProvider`.
- panels/boot-checks | Kiểm tra lúc khởi động | Chi tiết quy tắc của `Panel::check()` và `php artisan tinoleaf:check`.
:::
