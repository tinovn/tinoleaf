---
title: Nhiều panel trong một ứng dụng
navTitle: Nhiều panel
description: Đăng ký nhiều panel Rust trong một ứng dụng, phân quyền access theo vai trò, bộ chuyển panel trên Topbar, kiểm tra khởi động, nhiều kiểu Authenticatable và cờ --panel.
order: 82
---

Một ứng dụng Laravel for Rust có thể đăng ký nhiều `Panel` độc lập trong cùng một `TinoleafServiceProvider`, kể cả khi các panel dùng chung một kiểu người dùng `User` (ví dụ `/admin` cho chủ cửa hàng và `/warehouse` cho nhân viên bếp & kho) hoặc dùng nhiều kiểu `Authenticatable` khác nhau (ví dụ `AdminUser` và `PartnerUser`).

## Đăng ký nhiều panel {#dang-ky-nhieu-panel}

Nối chuỗi nhiều lời gọi `.panel(..)` trên cùng `TinoleafServiceProvider`:

```rust check="TinoleafServiceProvider,React,new,panel"
providers.add(
    TinoleafServiceProvider::<React>::new()
        .panel(crate::admin::panel)
        .panel(crate::warehouse::panel),
);
```

Mỗi panel giữ riêng mã `id`, tiền tố `path`, thương hiệu (`brand`, `brand_color`, `chrome_color`, `logo_url`), điều hướng, danh sách resource, widget và bộ đếm `rate_limit` tách biệt theo `panel.id`.

## Phân quyền `access` theo vai trò {#phan-quyen-access}

Mỗi panel khai báo hàm `.access(..)` và tuỳ chọn `.login_guard(..)` riêng:

```rust check="Panel,make,path,brand,brand_color,access,login_guard"
pub fn admin_panel() -> Panel<User> {
    Panel::make("admin")
        .path("/admin")
        .brand("Tiệm bánh Lá")
        .access(|user| user.role == "admin")
        .login_guard(|user| !user.is_locked)
}

pub fn warehouse_panel() -> Panel<User> {
    Panel::make("warehouse")
        .path("/warehouse")
        .brand("Bếp & Kho")
        .brand_color("#1a40a0")
        .access(|user| matches!(user.role.as_str(), "admin" | "warehouse"))
        .login_guard(|user| !user.is_locked)
}
```

- Khi hai panel dùng chung kiểu `User` (cùng guard phiên), người dùng đã đăng nhập ở `/admin` sang `/warehouse` vẫn phải đi qua cổng `access` và `login_guard` của `/warehouse`.
- Nếu nhân viên kho mở trực tiếp `/admin/_me` hoặc `/admin/_schema`, máy chủ trả `403` (hiển thị trang không có quyền) mà không huỷ phiên đang dùng ở `/warehouse`.
- Bấm Đăng xuất ở bất kỳ panel nào sẽ xoá phiên chung của guard đó.

## Bộ chuyển panel trên `Topbar` {#bo-chuyen-panel}

Phản hồi `GET {path}/_schema` chỉ phát trường `panels` (`PanelLink[]`) khi ứng dụng có từ 2 panel trở lên **và** người dùng đang đăng nhập vượt qua cả `access` lẫn `login_guard` của ít nhất **2 panel** (panel đang mở được đánh dấu `current: true`):

- **Không lộ panel ngoài quyền:** nhân viên kho chỉ vào được `/warehouse` sẽ không nhận trường `panels` và không bao giờ thấy sự tồn tại của `/admin`.
- **Hiển thị bằng `TopbarPicker`:** khi `panels` có từ 2 mục trở lên, bộ hiển thị gắn `TopbarPicker` vào vị trí `Topbar.left` (tự ẩn hoàn toàn khi chỉ có 1 panel khả dụng).
- **Tải trang đầy đủ khi chuyển:** chọn panel khác sẽ gọi `window.location.assign(path)` thay vì điều hướng SPA, bảo đảm trình duyệt nạp lại `data-boot`, màu thương hiệu, logo và làm sạch bộ đệm React Query cho panel đích.

## Lỗi kiểm tra lúc khởi động {#loi-khoi-dong}

Khi khởi động, `Panel::check` và `TinoleafServiceProvider::boot` chặn sớm các cấu hình xung đột trước khi nhận request:

| Lỗi cấu hình | Hành vi khi khởi động |
| --- | --- |
| Trùng `panel.id` | Dừng khởi động: mỗi panel phải có mã `id` riêng (ví dụ `"admin"` và `"warehouse"`). |
| Trùng `panel.path` | Bị router từ chối trùng đường dẫn khi dựng ứng dụng. |
| Đường dẫn lồng nhau | Dừng khởi động khi một đường dẫn là tiền tố phân đoạn của đường dẫn khác (ví dụ `/admin` và `/admin/warehouse`). Đặt ngang hàng như `/admin` và `/warehouse` (`/admin` và `/administration` vẫn hợp lệ vì khác phân đoạn). |
| Đường dẫn dưới `/vendor` | Dừng khởi động nếu `path` là `/vendor` hoặc bắt đầu bằng `/vendor/`, tránh đụng vùng phục vụ tài nguyên tĩnh `/vendor/tinoleaf/`. |
| Sai mã màu `brand_color` / `chrome_color` | Dừng khởi động nếu không đúng dạng `#rrggbb` (6 chữ số thập lục phân). |

## Nhiều kiểu `Authenticatable` {#nhieu-kieu-authenticatable}

Bạn có thể đăng ký các panel với kiểu người dùng khác nhau trong cùng một `TinoleafServiceProvider`:

```rust check="TinoleafServiceProvider,React,new,panel"
providers.add(
    TinoleafServiceProvider::<React>::new()
        .panel(crate::admin::panel)   // Panel<AdminUser>
        .panel(crate::partner::panel), // Panel<PartnerUser>
);
```

Mỗi kiểu `Authenticatable` đi theo guard và phiên xác thực riêng của framework. Bộ chuyển panel trên `_schema` chỉ liệt kê các panel có cùng kiểu người dùng `U` với phiên đang đăng nhập; panel thuộc kiểu người dùng khác không xuất hiện trong danh sách chuyển.

## Sinh resource theo panel với `--panel` {#co-panel-cli}

Lệnh `make:tinoleaf-resource` nhận cờ tuỳ chọn `--panel=<slug>` (mặc định là `admin`):

```sh
cargo run -- make:tinoleaf-resource StockMovement --generate --panel=warehouse
```

- Lệnh ghi tệp resource vào `src/warehouse/resources/stock_movement.rs` và in đúng đường dẫn cần khai báo ở `src/warehouse/resources/mod.rs` và `src/warehouse/mod.rs`.
- Nếu slug có dấu gạch ngang (ví dụ `--panel=back-office`), thư mục mô-đun Rust tự đổi `-` thành `_` (`src/back_office/resources/...`).
- Tệp policy vẫn nằm chung ở `src/policies/stock_movement.rs`; nếu tệp policy đã tồn tại từ panel khác, lệnh giữ nguyên không ghi đè.
- Giá trị `--panel` bắt buộc là slug hợp lệ (`[a-z0-9-]`, tối đa 64 ký tự, không bắt đầu bằng `-`); truyền sai dạng sẽ báo lỗi ngay và không tạo tệp nào.

:::cards
- panels | Panel | Xem toàn bộ phương thức cấu hình `Panel`, màu thương hiệu và logo.
- panels/boot-checks | Kiểm tra lúc khởi động | Xem danh sách đầy đủ các kiểm tra trước khi ứng dụng mở cổng.
- access | Phân quyền và truy cập | Hiểu cách `access`, `login_guard` và policy từng resource phối hợp với nhau.
:::
