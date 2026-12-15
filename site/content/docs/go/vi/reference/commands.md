---
title: Lệnh dòng lệnh
navTitle: Lệnh dòng lệnh
description: Tra cứu chi tiết tinoleaf:install, make:tinoleaf-resource và make:tinoleaf-user trong Laravel Go, kèm bảng ánh xạ kiểu trường và từ khoá nhạy cảm.
order: 121
---

Tinoleaf tự đăng ký hai lệnh sinh mã trong `Package.Register` ngay khi ứng dụng gắn `tinoleaf.New()` vào `laravel.Options.Packages`, và `tinoleaf:install` sinh thêm lệnh thứ ba (`make:tinoleaf-user`) vào mã nguồn ứng dụng. Mọi tệp đều mở độc quyền (`O_CREATE|O_EXCL`, tuyệt đối không ghi đè tệp cũ hay đi theo liên kết treo) và định dạng sẵn qua `go/format`.

## `tinoleaf:install` {#install}

```sh
go run . tinoleaf:install --path /admin --lang vi
```

- `--path` (mặc định `/admin`): đường dẫn gắn panel (chữ thường ASCII, số, `-`, `_`).
- `--lang` (mặc định `vi`, hoặc `en`): ngôn ngữ thông báo CLI và chú thích trong mã sinh.
- Sinh `admin/panel.go`, `policies/admin.go`, `commands/make_tinoleaf_user.go` (khi `models.User` khớp mẫu khởi tạo) và `admin/panel_test.go`, đồng thời in sẵn các dòng cần dán vào `bootstrap/app.go` và `commands/commands.go`.

## `make:tinoleaf-resource` {#make-resource}

```sh
go run . make:tinoleaf-resource Product --generate --lang vi
```

Sinh `admin/resources/<model>.go` và `policies/<model>.go` (cả năm hàm quyền `auth.Ability` đều trả `auth.Allow(false)`). Khi bật `--generate`, lệnh đọc thư mục `models/` bằng `go/ast` và ánh xạ các trường xuất công khai như sau:

| Kiểu / tên trường trên model | Cột trên bảng | Trường trên form và luật kiểm tra |
| --- | --- | --- |
| `string` (`Name`, `Title`, `Label`, `Code`, `SKU`, `Email`, `Slug`) | `NewTextColumn` (`.Searchable().Sortable()`) | `NewTextInput` (thêm `unique` cho `sku`, `email`, `code`, `slug`) |
| `string` (`Description`, `Content`, `Body`, `Note`, `Notes`, `Summary`, `Bio`, `Address`, `Details`) | Không đưa lên bảng | `NewTextarea` (`MaxLength(10_000)`) |
| `string` khác | `NewTextColumn` | `NewTextInput` (`MaxLength(255)`) |
| Số nguyên (`Price`, `Amount`, `Total`, `*Price`, `*Amount`, `*Total`, `*VND`) | `NewMoneyColumn` | `NewMoneyInput` (`Min(0)`) |
| Số khác (`int`, `int64`, `float64`…) | `NewNumberColumn` | `NewNumberInput` |
| `bool` | `NewToggleColumn` | `NewToggle` |
| `date.Date` / `time.Time` | `NewDateColumn` | `NewDatePicker` / `NewDateTimePicker` |
| Khoá ngoại có quan hệ `belongs_to` | `NewTextColumn` (`.Relationship(..)`) | `NewSelect` (`.Relationship(..)`, luật `exists`) |

## Danh sách trường nhạy cảm luôn bị loại trừ {#truong-nhay-cam}

Tên trường được tách từ theo cả `_` lẫn chữ hoa (`camelCase`) nên các tên ghép như `IsAdmin`, `Superadmin`, `AccessToken` hay `WalletBalance` đều tự động bị loại:

| Nhóm | Từ khoá và thẻ bị bỏ qua |
| --- | --- |
| Thông tin xác thực & bí mật | `password`, `passwd`, `pwd`, `pin`, `otp`, `token`, `secret`, `key`, `salt`, `hash`, `encrypted`, `credentials`, `recovery`, `factor`, `apikey`, `authtoken`, `passcode`, `twofactor` |
| Quyền hạn & trạng thái tài khoản | `admin`, `superuser`, `superadmin`, `staff`, `role`, `permission`, `scope`, `ability`, `access`, `owner`, `verified`, `locked`, `banned`, `blocked`, `suspended`, `disabled` (thêm `active` trên `User`) |
| Số dư tiền của người dùng | `balance`, `credit`, `wallet`, `points`, `salary`, `payout` |
| Định danh cá nhân & thẻ | `ssn`, `national`, `passport`, `iban`, `bank`, `card`, `cvv`, `cvc`, `cccd`, `cmnd` |
| Trường do ứng dụng quản lý | `id`, khoá chính, `created_at`, `updated_at`, `deleted_at`, `json:"-"`, kiểu chưa hỗ trợ tự động (map, slice, struct riêng) |

Model có tên (hoặc tên hàm số nhiều) trùng với các định danh đã dùng trong tệp sinh (`Context`, `Resource`, `Panel`, `Table`, `Form`, `Column`, `Field`, `Builder`, `Rules`, `Sometimes`, `Ability`, `Request`, `Values`) sẽ báo lỗi để lập trình viên viết tay rõ ràng.

## `make:tinoleaf-user` {#make-user}

```sh
go run . make:tinoleaf-user
```

Lệnh tương tác sinh tại `commands/make_tinoleaf_user.go`; hỏi tên, email (bắt buộc có `@`, tự cắt khoảng trắng) và mật khẩu (tối thiểu 12 ký tự) để tạo tài khoản quản trị đã xác minh email.

:::cards
- resources/creating-resources | Tạo resource | Quy trình sinh mã và đăng ký resource vào panel.
- access/sign-in-and-sessions | Đăng nhập và giới hạn thử | Cách `policies/admin.go` và `make:tinoleaf-user` phối hợp.
:::
