---
title: Cài đặt
navTitle: Cài đặt
description: Thêm module github.com/tinovn/tinoleaf/go vào ứng dụng Laravel Go, đăng ký package trong bootstrap/app.go và mở /admin.
order: 11
---

> [!NOTE]
> Bắt đầu từ một ứng dụng tạo bằng bộ khởi tạo Laravel Go `v0.3.0`, đã cấu hình cơ sở dữ liệu SQLite, PostgreSQL hoặc MySQL và chạy xong migration.

## Xem demo trực tuyến {#xem-demo}

Thử trực tiếp hai bản mẫu Shop trước khi cài: máy chủ Go và Rust phát cùng JSON `schema/v1` và nhúng chung một bộ hiển thị React.

:::demo

## Yêu cầu hệ thống {#yeu-cau}

| Thành phần | Phiên bản | Ghi chú |
| --- | --- | --- |
| Laravel Go | `go.laravel.com v0.3.0` | Có sẵn `models.User` và session guard; Tinoleaf tự cung cấp màn hình đăng nhập cho panel |
| Go | `1.27` | Cần cho phương thức generic của Go 1.27 (`Relationship`) và mã hoá JSON qua `encoding/json/v2` |
| Cơ sở dữ liệu | SQLite, PostgreSQL, MySQL / MariaDB | Tìm tiếng Việt không dấu tự động trên cả ba hệ (`go/sqlitefold` tăng tốc SQLite; PostgreSQL dùng `translate()`; MySQL dùng `replace()`) |
| Trình duyệt | ES2022 | Chrome, Edge, Firefox và Safari phiên bản hiện tại |

## Cài đặt module Go {#them-tinoleaf}

Kho mã nguồn `https://github.com/tinovn/tinoleaf` đã mở công khai theo giấy phép MIT. Cài đặt module ở thẻ `go/v0.2.13`:

```sh
go get github.com/tinovn/tinoleaf/go@v0.2.13
```

Module duy nhất `github.com/tinovn/tinoleaf/go` đã bao gồm toàn bộ builder có kiểu, HTTP handler, gói con `fold` và `sqlitefold`, lệnh sinh mã và bộ hiển thị React dựng sẵn (`go/dist`).

## Đăng ký package {#dang-ky-provider}

Trong `bootstrap/app.go`, thêm `tinoleaf.New(...)` vào `laravel.Options.Packages`. Ở lần chạy đầu tiên—trước khi lệnh `tinoleaf:install` tạo `admin/panel.go`—gọi `tinoleaf.New()` chưa truyền tham số để đăng ký lệnh CLI, sau đó đổi thành `tinoleaf.New(admin.Panel())`:

```go file="bootstrap/app.go" check="New"
import (
	tinoleaf "github.com/tinovn/tinoleaf/go"
	_ "github.com/tinovn/tinoleaf/go/sqlitefold"
)
```

{{go-snippet:provider-registration}}

Khi ứng dụng dùng SQLite (`modernc.org/sqlite`), giữ dòng import trống `_ "github.com/tinovn/tinoleaf/go/sqlitefold"`. Gói con này đăng ký hàm SQLite tất định `tinoleaf_fold` giúp tìm tiếng Việt không dấu nhanh; nếu bỏ import này, SQLite tự lùi về chuỗi `replace()` lồng nhau cho cùng kết quả nhưng chậm hơn. Khi dùng PostgreSQL hoặc MySQL, chỉ cần đăng ký `postgres.Driver` hoặc `mysql.Driver` trong `laravel.Options.Drivers` và không cần import `sqlitefold`.

## Khởi tạo khung panel {#cai-panel}

Chạy `tinoleaf:install` để tạo panel, policy truy cập, lệnh tạo người dùng quản trị và bài test khởi đầu:

```sh
go run . tinoleaf:install
```

Lệnh mở tệp bằng `O_CREATE|O_EXCL` nên không bao giờ ghi đè tệp đã có:

- `admin/panel.go` và `admin/panel_test.go`
- `policies/admin.go`
- `commands/make_tinoleaf_user.go` (khi `models.User` khớp các trường của bộ khởi tạo)

Thêm `&commands.MakeTinoleafUser{}` vào `commands.All` trong `commands/commands.go` và cập nhật `tinoleaf.New(admin.Panel())` trong `bootstrap/app.go` theo hướng dẫn lệnh in ra. Dùng `--path=/duong-dan` để đổi tiền tố URL hoặc `--lang=en` để sinh chú thích tiếng Anh.

## Chọn ai được vào panel {#chon-ai-duoc-vao}

Panel kiểm tra `Access` (`auth.Ability[models.User]`) và `LoginGuard` (`func(*models.User) bool`) cả lúc đăng nhập lẫn ở mọi request tiếp theo. Trong `go/examples/shop`, quản trị viên đã xác minh email được phép vào:

{{go-snippet:admin-policy}}

> [!WARNING]
> Nếu `models.User` không có trường `IsAdmin bool`, `tinoleaf:install` sinh mảng rỗng `AdminEmails = []string{}` (khi có `EmailVerifiedAt *time.Time`) hoặc từ chối toàn bộ. Chưa sửa `policies/admin.go` thì chưa ai đăng nhập được vào `/admin`.

## Tạo người dùng quản trị và chạy ứng dụng {#tao-nguoi-dung-va-dang-nhap}

```sh
go run . make:tinoleaf-user
go run . serve
```

Lệnh `make:tinoleaf-user` hỏi tên, email và mật khẩu tối thiểu 12 ký tự. Mở `/admin` trên trình duyệt để đăng nhập.

## Bảng migration tuỳ chọn {#bang-migration-tuy-chon}

Khi bật thông báo cơ sở dữ liệu (`.DatabaseNotifications()`), xác thực hai bước (`Profile.TwoFactor`), lưu tuỳ chỉnh bảng theo người dùng (`.TablePreferences()`) hoặc góc nhìn lối tắt đã lưu (`.SavedViews(..)`), đăng ký các migration dựng sẵn trong `database/migrations/migrations.go`: `tinoleaf.CreateNotificationsTable`, `tinoleaf.CreateTwoFactorTable`, `tinoleaf.CreateTablePreferencesTable` (bảng `tinoleaf_table_preferences`) và `tinoleaf.CreateSavedViewsTable` (bảng `tinoleaf_saved_views`).

## Đặc điểm thiết kế theo phong cách Go {#dac-diem-ban-go}

- **Policy dùng `auth.Ability[U]`:** năm quyền của resource khớp chuẩn Laravel Go (`CanViewAny auth.Ability[U]`, quyền theo bản ghi là `func(*M) auth.Ability[U]`). Để trống `Query` hoặc một trong năm quyền sẽ khiến `laravel.New` dừng ngay lúc khởi động.
- **Con trỏ trường struct có kiểm kiểu:** cột và ô nhập nhận con trỏ trường từ bản ghi mẫu (`&p.Name`, `&p.Price`) đọc qua `db.Fields`, kiểm tra kiểu số, boolean và ngày giờ ngay lúc biên dịch.
- **Cookie CSRF mã hoá:** Laravel Go mã hoá cookie `XSRF-TOKEN`; renderer chép nguyên giá trị sang header `X-XSRF-TOKEN` để `ValidateCSRFToken` tự giải mã và xác thực.

:::cards
- getting-started/quickstart | Bắt đầu nhanh | Sinh và tuỳ chỉnh resource `Products` đầu tiên bằng Go.
- guides/databases-and-search | Cơ sở dữ liệu và tìm kiếm | Cấu hình PostgreSQL hoặc MySQL và đánh chỉ mục tìm kiếm tiếng Việt không dấu.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem đầy đủ các kiểm tra `tinoleaf.New` thực hiện khi khởi tạo ứng dụng.
:::
