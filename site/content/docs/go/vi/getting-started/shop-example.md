---
title: Ứng dụng mẫu Shop
navTitle: Ứng dụng mẫu Shop
description: Khám phá go/examples/shop — ứng dụng tiệm bánh hoàn chỉnh trên Laravel Go dùng chung schema v1, dữ liệu mẫu và bộ test đầu-cuối với bản Rust.
order: 13
---

`go/examples/shop` là ứng dụng quản lý tiệm bánh hoàn chỉnh trên Laravel Go `v0.3.0` và SQLite (`modernc.org/sqlite`). Mọi đoạn mã Go trên trang tài liệu được trích tự động từ `go/examples/shop` lúc dựng trang, bản demo tại `/go/admin` chạy chính binary tĩnh này và vượt qua nguyên bộ kiểm thử Playwright của renderer (`E2E_SHOP=go`).

## Bốn resource và cấu trúc menu {#bon-resource}

`admin/panel.go` chia bốn resource vào hai nhóm menu tiếng Việt và đăng ký hai widget bảng điều khiển:

| Nhóm menu | Hàm khởi tạo | Slug | Điểm nổi bật |
| --- | --- | --- | --- |
| `Bán hàng` | `resources.Orders()` | `orders` | `NewBadgeColumn` 5 trạng thái đơn, `NewSelectFilter` dạng chip, ô chọn khách hàng có tìm kiếm và `NavigationBadge` đếm đơn mới |
| `Bán hàng` | `resources.Customers()` | `customers` | `NewTextColumn` kèm dòng phụ `.Description(&c.Email)`, nhãn hạng khách (`vip`, `new`, `regular`) và ô nhập `Email()`/`Tel()` |
| `Hàng hoá` | `resources.Products()` | `products` | `NewMoneyColumn` và `NewMoneyInput` tiền VND, `NewNumberColumn` hậu tố `"cái"`, `NewTernaryFilter` và khối giá `.Aside()` |
| `Hàng hoá` | `resources.Categories()` | `categories` | Luật slug chữ thường ASCII và hàm `Delete` trả `http.StatusConflict` (`409`) khi danh mục còn sản phẩm |

## Dữ liệu mẫu cố định và tài khoản demo {#du-lieu-mau}

`database/seeders/` tạo cùng bộ dữ liệu tiếng Việt cố định như bản Shop Rust:

- `6` danh mục, `60` sản phẩm, `150` khách hàng (email `@example.vn`, số điện thoại che giữa) và `300` đơn hàng.
- Lệnh `shop:demo-users` (`go/examples/shop/commands/demo_users.go`) tạo `admin@example.com`, `admin2@example.com` (vào được cả hai panel), `kho@example.com` (chỉ vào panel Bếp & Kho `/warehouse` của `warehouse/panel.go`) và `user@example.com` (bị `policies.ViewPanel` từ chối), đọc mật khẩu từ `SHOP_ADMIN_PASSWORD` (tối thiểu 12 ký tự). Lệnh chỉ chạy khi `APP_ENV` là `local` hoặc `testing`.

```sh
go run . migrate:fresh --seed
SHOP_ADMIN_PASSWORD=tinoleaf-local-dev go run . shop:demo-users
go run . serve
```

## Số liệu trên bảng điều khiển {#so-lieu-tong-quan}

`go/examples/shop/admin/dashboard.go` khai báo hai widget:

1. `Numbers(orders, customers, products)` (`NewStatsWidget[models.User]("so-lieu")`) tính doanh thu tháng, đơn hàng và khách mới so với **cùng kỳ tháng trước** theo múi giờ `Asia/Ho_Chi_Minh`, cùng số sản phẩm có tồn kho dưới `10`.
2. `LatestOrders(orders)` (`NewTableWidget("don-moi", orders, 5, ...)`) hiển thị 5 đơn mới nhất.

## Chạy bộ kiểm thử Go {#chay-kiem-thu}

```sh
go test -count=1 ./...
```

Chạy `go test -count=1 ./...` tại thư mục `go/` cho unit test của gói và tại `go/examples/shop/` cho feature test (`tests/feature/admin_access_test.go`, `admin_crud_test.go`, `admin_dashboard_test.go`, `trusted_proxy_test.go`), đối chiếu mọi phản hồi với `schema/v1/tinoleaf.schema.json` qua `schematest.Assert`.

:::cards
- widgets | Bảng điều khiển và widget | Cách `NewStatsWidget` và `NewTableWidget` tính số liệu theo quyền người dùng.
- testing | Kiểm thử | Cách viết feature test kiểm tra JSON Schema bằng Go.
:::
