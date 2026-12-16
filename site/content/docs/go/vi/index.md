---
title: Giới thiệu
navTitle: Giới thiệu
description: Khu quản trị có kiểm tra kiểu cho Laravel Go, dùng chung lược đồ JSON v1 và bộ hiển thị React nhúng sẵn của Tinoleaf.
order: 1
---

Tinoleaf cho [Laravel Go](https://go.laravel.com) (`github.com/tinovn/tinoleaf/go`) giúp bạn khai báo resource, bảng dữ liệu, biểu mẫu, chính sách phân quyền và widget thống kê bằng mã Go có kiểm tra kiểu. Máy chủ phát cùng JSON `schema/v1` và hợp đồng HTTP như bản Rust, đồng thời nhúng cùng gói giao diện React Tino Design System v2 (`go/dist`).

:::demo

## Vì sao chọn Tinoleaf bản Go {#vi-sao-chon-tinoleaf-go}

- **Ưu tiên tiếng Việt, có sẵn tiếng Anh:** panel mặc định dùng `tinoleaf.Vi` và múi giờ `Asia/Ho_Chi_Minh`, tích hợp sẵn `tinoleaf.En`.
- **Tiền VND dạng số nguyên:** `NewMoneyColumn` và `NewMoneyInput` chỉ nhận con trỏ trường số nguyên, mặc định `VND`, không sai số dấu phẩy động.
- **Tìm kiếm tiếng Việt không dấu:** tự động chạy trên SQLite (nhanh hơn với `_ "github.com/tinovn/tinoleaf/go/sqlitefold"` đăng ký hàm `tinoleaf_fold`), PostgreSQL và MySQL / MariaDB cho cả NFC lẫn NFD, luôn thoát ký tự đại diện của `LIKE`.
- **Generics kiểm kiểu lúc biên dịch và kiểm tra lúc khởi động:** các builder đọc con trỏ trường (`&p.Name`) qua `db.Fields` cùng ràng buộc kiểu generic của Go 1.27, và `tinoleaf.New` kiểm tra toàn bộ policy, slug, quan hệ và id widget khi khởi tạo ứng dụng.
- **Lệnh sinh mã mặc định từ chối:** `tinoleaf:install` và `make:tinoleaf-resource` không ghi đè tệp cũ, tự bỏ qua trường nhạy cảm và sinh policy trả `auth.Allow(false)` cho đến khi bạn chỉnh sửa.
- **Tệp thực thi tĩnh duy nhất:** `go:embed dist` đóng gói giao diện ngay trong binary Go (tương thích `CGO_ENABLED=0`), không cần Node.js khi vận hành.

## Ma trận hỗ trợ bản go/v0.2.0 {#ma-tran-ho-tro}

| Thành phần | Hỗ trợ ở go/v0.2.0 | Mức kiểm chứng |
| --- | --- | --- |
| Laravel Go | `go.laravel.com v0.3.0` | Kiểm thử trên `v0.3.0` |
| Go | `1.27` | Kiểm thử trên `1.27.1` (dùng phương thức generic của Go 1.27) |
| SQLite | Hỗ trợ đầy đủ kèm tìm kiếm tiếng Việt không dấu (`go/sqlitefold` hoặc `replace()`) | Chạy trên mọi lượt CI (`go/` và `go/examples/shop`) |
| PostgreSQL | Hỗ trợ đầy đủ kèm tìm kiếm tiếng Việt không dấu (`translate`) | Kiểm thử trên PostgreSQL 18 qua `TINOLEAF_TEST_DATABASE_URL` (`go/` và `go/examples/shop`) |
| MySQL | Hỗ trợ (MySQL / MariaDB) kèm tìm kiếm tiếng Việt không dấu | Kiểm thử trên MySQL 8.4 qua `TINOLEAF_TEST_DATABASE_URL` (`go/` và `go/examples/shop`) |
| Ngôn ngữ giao diện | Tiếng Việt (`tinoleaf.Vi`), Tiếng Anh (`tinoleaf.En`) | Kiểm thử đầu-cuối cả hai ngôn ngữ |
| Trình duyệt | Trình duyệt hiện đại hỗ trợ ES2022 modules | Vượt qua nguyên bộ Playwright chung của renderer (`E2E_SHOP=go`) |

## Bốn bước dựng panel {#bon-buoc-dung-panel}

1. Cài đặt module Go công khai bằng lệnh `go get github.com/tinovn/tinoleaf/go@go/v0.2.0`.
2. Đăng ký `tinoleaf.New(...)` trong `bootstrap/app.go` (kèm `_ "github.com/tinovn/tinoleaf/go/sqlitefold"` nếu dùng SQLite) rồi chạy `go run . tinoleaf:install`.
3. Sinh resource từ model bằng `go run . make:tinoleaf-resource Product --generate` và mở quyền trong thư mục `policies/`.
4. Tạo tài khoản quản trị bằng `go run . make:tinoleaf-user` và mở `/admin`.

:::cards
- getting-started/installation | Cài đặt | Thêm module Go, đăng ký package trong `bootstrap/app.go` và khởi tạo `/admin`.
- getting-started/quickstart | Bắt đầu nhanh | Dựng, cấp quyền và kiểm thử hoàn chỉnh resource Sản phẩm bằng Go.
- resources | Resource | Hiểu cách `tinoleaf.Resource[M, U]` tạo ra trang danh sách, tạo mới và chỉnh sửa.
- tables/sqlitefold | Gói sqlitefold và fold | Cơ chế chuẩn hoá dấu tiếng Việt trên SQLite của `go/sqlitefold` và `go/fold`.
:::
