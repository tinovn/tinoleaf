---
title: Kiểm thử
navTitle: Tổng quan
sectionTitle: Kiểm thử
description: Viết bài kiểm thử cho toàn bộ endpoint, policy, phạm vi dòng, lỗi kiểm tra dữ liệu và chuẩn schema v1 của panel Rust bằng #[laravel::test].
order: 100
---

Do Tinoleaf đăng ký các route chuẩn dưới `{path}`, bạn kiểm thử toàn bộ khu quản trị trực tiếp bằng `laravel::testing::prelude::*` trong `#[laravel::test]` mà không cần mở trình duyệt cho từng kịch bản CRUD hay phân quyền.

## Bài test khởi đầu từ `tinoleaf:install` {#test-khoi-dau}

`tinoleaf:install` sinh sẵn `tests/admin_panel.rs` kiểm tra khách chưa đăng nhập gọi `/admin/_me` nhận `401` và xác nhận panel vượt qua `Panel::check` ngay khi khởi tạo ứng dụng test.

## Kiểm thử CRUD, tìm kiếm, bộ lọc và kiểm tra dữ liệu {#test-crud}

Dùng `.acting_as(&admin)` trên `Application` để gọi `_schema`, `_rows`, `_records`, `_action/{slug}/bulk_delete` và `_widgets/{id}`, kết hợp đối chiếu JSON trả về với `schema/v1/tinoleaf.schema.json`:

{{snippet:products-test}}

## Năm kịch bản nên kiểm cho mọi resource {#nam-kich-ban}

1. **Từ chối khách và người dùng thường:** `GET {path}/_me` và `GET {path}/_rows/{slug}` trả `401` với khách; tài khoản thường trả `403` khi gắn `.acting_as(&regular_user)` và trả `422` đồng nhất khi đăng nhập qua `POST {path}/_login`.
2. **Giới hạn phạm vi dòng (`404`):** đọc, sửa, xoá hoặc xoá hàng loạt bản ghi nằm ngoài `R::query(user)` luôn trả `404` (không lộ `403` hay `422`).
3. **Kiểm quyền trước kiểm dữ liệu (`403` trước `422`):** gửi thân JSON sai quy tắc bằng tài khoản bị từ chối `can_create` hoặc `can_update` phải nhận `403`, chứng minh trình kiểm dữ liệu và truy vấn `unique` không bị kích hoạt.
4. **Sửa một phần bằng `PATCH`:** chỉ gửi vài trường lên `PATCH` sẽ cập nhật đúng các cột đó và giữ nguyên dữ liệu cũ ở các cột còn lại.
5. **Header bảo mật:** mọi phản hồi (kể cả `401`, `403`, `404`, `422`) đều có `Content-Security-Policy` kèm `frame-ancestors 'none'` và `X-Frame-Options: DENY`.

:::cards
- reference/http-contract | Schema v1 và hợp đồng HTTP | Tra cứu mẫu URI, thân JSON và mã trạng thái để viết kiểm thử.
- getting-started/shop-example | Ứng dụng mẫu Shop | Tham khảo trọn bộ test tích hợp trong `examples/shop/tests/`.
:::
