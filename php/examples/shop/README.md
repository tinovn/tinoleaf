# Shop: app mẫu của Tinoleaf bản PHP

Một tiệm bánh chạy trên Laravel 13, dùng làm test tích hợp và máy chủ cho test e2e của renderer Tinoleaf bản PHP (dữ liệu trùng Shop Go ở `go/examples/shop` và Shop Rust ở `examples/shop`). Không phát hành. Chạy mặc định trên SQLite.

Gói ứng dụng riêng `tinovn/tinoleaf-shop`, liên kết trực tiếp gói `tinovn/tinoleaf` ở gốc repo qua path repository `../../..` (`symlink: true`).

> Lưu ý: giai đoạn này dựng phần dữ liệu, model, seeder, lệnh mẫu và route của ứng dụng; panel quản trị (`/admin`, `/warehouse`), policy, resource, widget và các lệnh phụ thuộc gói Tinoleaf (`make:tinoleaf-user`, tạo thông báo mẫu) được bổ sung ở bước sau khi gói hoàn thiện.

## Khác với starter `laravel/laravel`

- Bỏ toàn bộ Vite, Node, JS/CSS (`package.json`, `vite.config.js`, `resources/js`, `resources/css`) và test mẫu; giữ trang chào `resources/views/welcome.blade.php` đơn giản trả HTTP 200.
- Thêm `repositories` trỏ `../../..` và phụ thuộc `tinovn/tinoleaf: *@dev` trong `composer.json`.
- Thêm 13 migration của Shop khớp cấu trúc Shop Go (`users` mở rộng cột quản trị/kho/nhân viên, `categories`, `products` kèm trường đa giá trị/`deleted_at`/`image_path`/khuyến mãi/thông số/v18, `customers`, `orders` kèm `note`, `tags` và bảng nối `product_tag`).
  - **Không** tạo hai bảng `tinoleaf_notifications` và `tinoleaf_two_factor` trong app: gói `tinovn/tinoleaf` sẽ tự cung cấp migration riêng cho hai bảng này.
- Thêm 6 model Eloquent (`User`, `Category`, `Product` dùng `SoftDeletes`, `Customer`, `Order`, `Tag`), 5 factory, 4 seeder tất định (`DatabaseSeeder`, `CatalogSeeder`, `CustomerSeeder`, `OrderSeeder`) kèm ảnh mẫu trong `database/seeders/images/`.
- Thêm lệnh `shop:demo-users`, điểm cuối `GET`/`PUT /shop/working-store`, ảnh `public/login-hero.svg` và script `scripts/run-shop-e2e.sh`.

## Chạy thử

```sh
cd php/examples/shop
composer install
cp .env.example .env
php artisan key:generate
touch database/database.sqlite
php artisan migrate:fresh --seed        # 6 danh mục, 60 sản phẩm + 2 trong thùng rác, 4 thẻ, 150 khách, 300 đơn
SHOP_ADMIN_PASSWORD='mật khẩu của bạn' php artisan shop:demo-users
php artisan serve                       # http://127.0.0.1:8000/
```

`shop:demo-users` chỉ chạy khi `APP_ENV` là `local` hoặc `testing`, yêu cầu `SHOP_ADMIN_PASSWORD` dài ít nhất 12 ký tự. Lệnh tạo/cập nhật 4 tài khoản: `admin@example.com` (`owner`), `admin2@example.com` (`manager`), `kho@example.com` (`kitchen`), và `user@example.com` (không có quyền quản trị).

## Chạy máy chủ cho e2e

```sh
SHOP_ADMIN_PASSWORD='mật khẩu của bạn' php/examples/shop/scripts/run-shop-e2e.sh 3606
```

Script tạo cơ sở dữ liệu SQLite mới trong thư mục tạm, sinh `APP_KEY` tạm, chạy `migrate:fresh --seed` và `shop:demo-users`, rồi khởi chạy `php artisan serve` với `PHP_CLI_SERVER_WORKERS=4` trên `127.0.0.1:<cổng>`. Dừng bằng `Ctrl+C` hoặc `SIGTERM`; thư mục tạm tự động bị xoá.

## Chạy test

```sh
cd php/examples/shop
php artisan test
```

Bộ test dùng SQLite bộ nhớ (`:memory:`), kiểm tra migration, dữ liệu seeder trùng Shop Go, ràng buộc khoá ngoại, tính idempotent, lệnh `shop:demo-users`, điểm cuối `/shop/working-store` và tệp `public/login-hero.svg`.
