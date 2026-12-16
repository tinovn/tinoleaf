---
title: Tạo resource
navTitle: Tạo resource
description: Sinh Resource Rust có kiểm kiểu và policy mặc định từ chối từ tệp model, rà soát trường nhạy cảm bị loại và đăng ký vào Panel.
order: 31
---

Bạn có thể tự viết trait `Resource` hoặc sinh tự động từ tệp model sẵn có trong `src/models/` bằng lệnh `make:tinoleaf-resource`.

## Sinh mã tự động từ model {#sinh-tu-model}

Thêm cờ `--generate` để lệnh đọc `src/models/<model>.rs` bằng `syn` và điền sẵn cột bảng, trường form cùng hai struct input:

```sh
cargo run -- make:tinoleaf-resource Product --generate
```

Nếu không truyền `--generate`, lệnh tạo khung trống với `create` và `update` trả mã `501` kèm ghi chú `TODO` để bạn tự điền thủ công.

Lệnh tạo mới hai tệp (không bao giờ ghi đè tệp đã tồn tại):

- `src/admin/resources/product.rs` — `ProductResource`, `ProductCreateInput` và `ProductUpdateInput`
- `src/policies/product.rs` — `ProductPolicy` với cả năm hàm quyền đều trả `false`

## Tự động loại bỏ trường nhạy cảm {#loai-truong-nhay-cam}

Để tránh lộ dữ liệu hoặc gán nhầm trường đặc quyền từ giao diện quản trị, `--generate` tách tên trường theo từ (cả `snake_case` lẫn `camelCase`) và tự loại bỏ:

- **Khoá và mốc thời gian:** `id`, `#[key]`, `created_at`, `updated_at`, `deleted_at` và mọi trường gắn `#[serde(skip)]`.
- **Bí mật xác thực:** `password`, `token`, `secret`, `api_key`, `otp`, `pin`, `two_factor_secret`, `hash`, `salt`.
- **Cờ cấp quyền và khoá tài khoản:** `is_admin`, `role`, `permission`, `scope`, `verified`, `locked`, `banned`, `suspended`, `owner`.
- **Số dư tài chính và định danh cá nhân:** `balance`, `wallet`, `credit`, `salary`, `passport`, `national_id`, `cccd`, `cmnd`, `card`, `cvv`, `iban`.

Mọi trường bị bỏ qua đều được liệt kê kèm lý do ở đầu tệp resource. Nếu trường bị bỏ là trường bắt buộc (không phải `Option<T>` và không có `#[default]`), lệnh sẽ in cảnh báo và gắn `TODO` trong hàm `create`.

## Đăng ký vào panel {#dang-ky-panel}

Khai báo module trong `src/admin/resources/mod.rs` và `src/policies/mod.rs`, sau đó gắn resource vào `Panel`:

```rust file="src/admin/mod.rs" check="Panel,navigation_group,resource"
Panel::make("admin")
    .navigation_group("Hàng hoá")
    .resource::<resources::ProductResource>()
    .resource::<resources::CategoryResource>()
```

> [!WARNING]
> Trong phạm vi một panel, mỗi model chỉ được gắn **tối đa một resource** vì tiêu đề quan hệ và danh sách `_options` tìm resource đích theo `TypeId` của model (các panel khác nhau trong cùng ứng dụng vẫn có thể đăng ký resource riêng cho cùng model). Nếu resource có cột hoặc trường `.relationship(Category::name)`, bạn phải đăng ký cả `CategoryResource` vào panel, nếu không `Panel::check` sẽ dừng ứng dụng lúc khởi động.

:::cards
- resources/authorization | Phân quyền resource | Mở các hàm quyền đang trả `false` trong `src/policies/`.
- reference/commands | Lệnh dòng lệnh | Bảng ánh xạ kiểu dữ liệu chi tiết và danh sách tên model đặt riêng.
:::
