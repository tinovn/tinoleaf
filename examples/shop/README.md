# Shop: app mẫu của Tinoleaf

Một tiệm bánh chạy trên Laravel for Rust (bản chép starter, giữ Inertia và trang Welcome), có panel quản trị
Tinoleaf ở `/admin`. Shop là test tích hợp của Tinoleaf, nguồn đoạn mã cho trang tài liệu và máy chủ cho test
e2e của renderer. Không phát hành (`publish = false`). Tinoleaf 0.1 chạy Shop trên SQLite.

## Chạy thử

```sh
cd examples/shop
cp .env.example .env
cargo run -p shop -- key:generate                  # đặt APP_KEY trong .env
cargo run -p shop -- migrate:fresh --seed          # 6 danh mục, 60 sản phẩm, 150 khách, 300 đơn
SHOP_ADMIN_PASSWORD='mật khẩu của bạn' cargo run -p shop -- shop:demo-users
cargo run -p shop                                  # http://127.0.0.1:8000/admin
```

`shop:demo-users` chỉ chạy khi `APP_ENV` là `local` hoặc `testing`. Nó tạo `admin@example.com` và
`admin2@example.com` (vào được panel) và `user@example.com` (không vào được), cùng mật khẩu lấy từ
`SHOP_ADMIN_PASSWORD` (ít nhất 12 ký tự).
Muốn tự đặt người quản trị: `cargo run -p shop -- make:tinoleaf-user`.

Cho test e2e: `SHOP_ADMIN_PASSWORD='…' examples/shop/scripts/run-shop-e2e.sh <cổng>` dựng Shop, tạo
SQLite mới trong thư mục tạm, nạp dữ liệu mẫu, tạo ba người dùng trên rồi chạy máy chủ ở cổng đó. Dừng bằng
Ctrl+C; thư mục tạm bị xoá.

## Tinoleaf nằm ở đâu

| Tệp | Có từ |
|---|---|
| `src/app.rs` | dòng `providers.add(TinoleafServiceProvider::<React>::new().panel(crate::admin::panel))` |
| `src/admin/mod.rs` | `tinoleaf:install`, thêm resource và widget |
| `src/admin/resources/*.rs` | `make:tinoleaf-resource <Model> --generate`, rồi sửa tay theo thiết kế |
| `src/admin/dashboard.rs` | viết tay: 4 con số và 5 đơn mới nhất |
| `src/policies/*.rs` | `tinoleaf:install` và `make:tinoleaf-resource` (mặc định từ chối), sửa thành `user.is_admin` |
| `src/console/make_tinoleaf_user.rs` | `tinoleaf:install` |
| `tests/admin_panel.rs` | `tinoleaf:install` |

`User` có thêm cột `is_admin`. Ngoài các tệp trên, Shop giữ nguyên như starter.

## Test

`cargo test -p shop`: khách nhận `401`, người dùng thường `403` (đăng nhập vào panel thì nhận cùng một
`422` như sai mật khẩu), người quản trị đọc được mọi endpoint; mọi JSON được kiểm theo
`schema/v1/tinoleaf.schema.json` và có header bảo mật. Trang Welcome và API của starter vẫn chạy.

## Đoạn mã cho trang tài liệu

Trang tài liệu (`site/`) lấy đoạn mã giữa `// docs:start <id>` và `// docs:end` (lồng nhau được). Id cố định:
`provider-registration`, `panel`, `admin-policy`, `product-resource` (trong đó có `product-table`, `product-form`,
`product-access`, `product-input`), `product-policy`, `dashboard-widgets`, `products-test`. Thiếu id mà trang cần thì
site dựng lỗi.
