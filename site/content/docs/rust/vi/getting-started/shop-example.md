---
title: Ứng dụng mẫu Shop
navTitle: Ứng dụng mẫu Shop
description: Khám phá examples/shop — ứng dụng tiệm bánh hoàn chỉnh trên Laravel for Rust với 4 resource, widget thống kê, dữ liệu mẫu tiếng Việt và bộ kiểm thử tích hợp.
order: 13
---

`examples/shop` trong kho mã Tinoleaf là ứng dụng quản lý tiệm bánh hoàn chỉnh viết trên Laravel for Rust `0.3` và SQLite. Mọi đoạn mã mẫu trong tài liệu bản Rust đều được trích tự động từ `examples/shop` lúc dựng trang, và bản demo trực tuyến tại `/rust/admin` chạy chính tệp thực thi này.

## Bốn resource và cấu trúc menu {#bon-resource}

Panel của Shop chia bốn resource vào hai nhóm menu tiếng Việt và gắn hai widget trên trang tổng quan:

| Nhóm menu | Resource | Slug | Điểm nổi bật |
| --- | --- | --- | --- |
| `Bán hàng` | `OrderResource` | `orders` | `BadgeColumn` 5 màu trạng thái, `SelectFilter` dạng chip, ô chọn khách hàng có tìm kiếm và `navigation_badge` đếm đơn chờ xử lý |
| `Bán hàng` | `CustomerResource` | `customers` | `TextColumn` kèm dòng phụ `.description(Customer::email)`, nhãn hạng khách (`vip`, `new`, `regular`) và ô nhập `email`/`tel` |
| `Hàng hoá` | `ProductResource` | `products` | `MoneyColumn` và `MoneyInput` tiền VND, `NumberColumn` hậu tố `"cái"`, `TernaryFilter` và khối giá `.aside()` bên phải |
| `Cài đặt` (`Hàng hoá`) | `CategoryResource` | `categories` | Nằm trong nhóm menu `cai-dat`, kéo thả đổi thứ tự, kiểm tra slug chữ thường ASCII và hàm `delete` tuỳ chỉnh trả `409` kèm số sản phẩm khi danh mục chưa trống |

## Dữ liệu mẫu cố định và tài khoản demo {#du-lieu-mau}

Seeder của Shop tạo bộ dữ liệu tiếng Việt cố định (không ngẫu nhiên) dưới 1 giây trên SQLite:

- `6` danh mục, `60` sản phẩm bánh, `150` khách hàng (email `@example.vn`, số điện thoại che giữa) và `300` đơn hàng (đơn mới nhất `10482` đặt trước thời điểm chạy seeder 34 phút).
- Lệnh `shop:demo-users` (`examples/shop/src/console/demo_users.rs`) tạo `admin@example.com`, `admin2@example.com` (vào được cả hai panel), `kho@example.com` (chỉ vào panel Bếp & Kho `/warehouse` của `src/warehouse/mod.rs`) và `user@example.com` (bị `AdminPolicy` từ chối), đọc mật khẩu từ biến môi trường `SHOP_ADMIN_PASSWORD` (ít nhất 12 ký tự). Lệnh chỉ chạy khi `APP_ENV` là `local` hoặc `testing`.

```sh
cargo run -p shop -- migrate:fresh --seed
SHOP_ADMIN_PASSWORD=tinoleaf-local-dev cargo run -p shop -- shop:demo-users
cargo run -p shop
```

## Số liệu trên bảng điều khiển {#so-lieu-tong-quan}

`examples/shop/src/admin/dashboard.rs` khai báo hai widget:

1. `StatsWidget::make("so-lieu")` tính doanh thu tháng (`new`, `ship`, `paid`), tổng đơn hàng, khách mới—so sánh với **cùng kỳ tháng trước** theo múi giờ `Asia/Ho_Chi_Minh`—và số sản phẩm có tồn kho dưới `10`.
2. `TableWidget::<OrderResource>::latest("don-moi", 5)` hiển thị 5 đơn hàng mới nhất kèm tên khách hàng và nhãn trạng thái.

## Chạy bộ kiểm thử tích hợp của Shop {#chay-kiem-thu}

```sh
cargo test -p shop --locked
```

Bộ test trong `examples/shop/tests/` kiểm tra toàn bộ endpoint dưới quyền quản trị viên (`200`/`201`/`204`, đối chiếu trực tiếp với `schema/v1/tinoleaf.schema.json`), người dùng thường (`422` ở `_login`, `403` khi đã có phiên) và khách chưa đăng nhập (`401`), cùng header bảo mật và cấu hình proxy tin cậy.

:::cards
- widgets | Bảng điều khiển và widget | Cách `StatsWidget` và `TableWidget` tính số liệu trong phạm vi người dùng.
- testing | Kiểm thử | Cách viết bài test tích hợp đối chiếu `schema/v1` cho ứng dụng của bạn.
:::
