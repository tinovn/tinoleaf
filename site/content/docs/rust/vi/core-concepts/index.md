---
title: Khái niệm cốt lõi
navTitle: Tổng quan
sectionTitle: Khái niệm cốt lõi
description: Hiểu cách Tinoleaf tách bạch phần khai báo Rust có kiểm kiểu, hợp đồng JSON schema v1 trung lập ngôn ngữ và bộ hiển thị React nhúng sẵn.
order: 20
---

Tinoleaf gồm ba tầng độc lập nối với nhau qua một hợp đồng JSON duy nhất (`schema/v1/tinoleaf.schema.json`). Trình duyệt không chạy template phía máy chủ, và máy chủ cũng không sinh HTML tuỳ biến ngoài một trang khung tối thiểu chứa `data-boot`.

## Ba thành phần và một hợp đồng {#ba-thanh-phan}

| Tầng | Vị trí | Trách nhiệm |
| --- | --- | --- |
| Khai báo của ứng dụng | Ứng dụng của bạn (`src/admin/`, `src/policies/`, `src/models/`) | Khai báo `Panel`, cài đặt trait `Resource`, các struct `CreateInput` / `UpdateInput`, policy và phạm vi `query(user)` |
| Lõi Rust của Tinoleaf | `crates/tinoleaf` | Biến builder thành route HTTP, kiểm `PanelAccess`, policy và `query(user)` trước khi kiểm dữ liệu, xuất JSON chuẩn `schema/v1` |
| Bộ hiển thị React nhúng | `crates/tinoleaf-react` (`dist/`) | Đọc `data-boot` và `_schema`, vẽ giao diện Tino Design System v2 sáng/tối, chỉ hiển thị nút thao tác mà `_can` cho phép |

## Vòng đời request và thứ tự kiểm tra bảo mật {#vong-doi-request}

Mọi endpoint của panel nằm trong nhóm middleware `web` của ứng dụng (phiên, cookie, CSRF của framework) và được gắn `SecurityHeaders` ở ngay đầu đường dẫn panel:

1. **Cổng vào panel (`PanelAccess`):** khách chưa đăng nhập nhận `401`; người dùng đã đăng nhập nhưng không qua `access(..)` hoặc `login_guard(..)` nhận `403`. Vì `login_guard` chạy trên mọi request, khoá tài khoản sẽ đóng ngay mọi phiên đang mở.
2. **Tra cứu resource và quyền mức resource:** Tinoleaf tìm resource theo `SLUG` và kiểm `can_view_any` hoặc `can_create` trước khi đọc thân dữ liệu gửi lên.
3. **Nạp dữ liệu trong phạm vi (`R::query(user)`):** đọc một bản ghi, sửa, xoá, xoá hàng loạt, widget bảng và tra cứu quan hệ đều đi qua `R::query(user)`. Khoá nằm ngoài phạm vi nhận `404` như không tồn tại.
4. **Kiểm quyền bản ghi trước khi kiểm tra dữ liệu:** `can_view`, `can_update` hoặc `can_delete` chạy trên bản ghi vừa nạp **trước** `request.validate::<T>()`. Người không có quyền luôn nhận `403`, không bao giờ thấy `422` và không kích hoạt truy vấn `unique` hay `exists`.
5. **Chiếu cột chặt chẽ:** phản hồi chỉ chứa đúng các cột đã khai báo trên bảng (hoặc trường trên form) kèm `_key` và `_can` từng dòng. Các trường khác của model không bao giờ rời khỏi máy chủ.

## Kiểm tra lúc biên dịch và lúc khởi động {#kiem-tra-bien-dich-va-khoi-dong}

Tinoleaf chặn lỗi cấu hình sớm nhất có thể:

- **Lúc chạy `cargo build`:** mỗi builder cột và trường nhận trực tiếp `laravel::model::Column<M, T>` như `MoneyColumn::make(Product::price)`. Truyền cột `String` vào `MoneyColumn`, dùng nhầm cột của model khác trong `Table<Product>`, hoặc thiếu một trong năm hàm quyền của `Resource` đều dừng biên dịch. Ngoài ra, `TinoleafServiceProvider::<R>` kiểm tra hằng `R::SCHEMA_VERSION == tinoleaf::SCHEMA_VERSION` ngay lúc biên dịch.
- **Lúc khởi động ứng dụng (`Panel::check`):** những ràng buộc liên kết nhiều kiểu—như kiểm tra model đích của `.relationship(Category::name)` đã đăng ký resource trong panel chưa, trùng slug, từ chối `CACHE_STORE=discard`, hay giới hạn `per_page`—chạy một lần ở `ServiceProvider::boot` và dừng ứng dụng kèm thông báo chỉ rõ cách sửa.

:::cards
- core-concepts/localization-and-money | Ngôn ngữ, tiền tệ và múi giờ | Ngôn ngữ mặc định tiếng Việt, tiền VND số nguyên và múi giờ `Asia/Ho_Chi_Minh`.
- core-concepts/renderer-crate | Crate bộ hiển thị | Cách trait `tinoleaf::Renderer` và `tinoleaf-react` nhúng gói giao diện vào binary.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Tra cứu toàn bộ endpoint JSON, mã trạng thái và quy tắc header.
:::
