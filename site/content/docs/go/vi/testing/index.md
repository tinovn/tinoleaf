---
title: Kiểm thử
navTitle: Tổng quan
sectionTitle: Kiểm thử
description: Viết bài kiểm thử cho toàn bộ endpoint, policy auth.Ability, phạm vi dòng, lỗi kiểm tra dữ liệu và chuẩn schema v1 của panel Go bằng tests.New(t).
order: 100
---

Do Tinoleaf đăng ký các route chuẩn dưới `{path}`, bạn kiểm thử toàn bộ khu quản trị trực tiếp bằng client HTTP của Laravel Go (`tests.New(t)` và `client.ActingAs(...)`) mà không cần khởi chạy trình duyệt cho từng bài test CRUD hay phân quyền.

## Bài test khởi đầu từ `tinoleaf:install` {#test-khoi-dau}

`tinoleaf:install` sinh sẵn `admin/panel_test.go` kiểm tra khách chưa đăng nhập gọi `/admin/_me` nhận `401` và xác nhận `tinoleaf.New(admin.Panel())` vượt qua toàn bộ bước kiểm tra cấu hình lúc khởi động.

## Kiểm thử CRUD, tìm kiếm, bộ lọc và kiểm tra dữ liệu {#test-crud}

Dùng `client.ActingAs(admin)` để gọi `_schema`, `_rows`, `_records`, `_action/{slug}/bulk_delete` và `_widgets/{id}`:

{{go-snippet:products-test}}

## Năm kịch bản nên kiểm cho mọi resource {#nam-kich-ban}

1. **Từ chối khách và người dùng thường:** `GET {path}/_me` và `GET {path}/_rows/{slug}` trả `401` với khách; tài khoản thường trả `403` qua `client.ActingAs(regularUser)` và trả `422` đồng nhất khi gửi `POST {path}/_login`.
2. **Giới hạn phạm vi dòng (`404`):** đọc, sửa, xoá hoặc xoá hàng loạt bản ghi nằm ngoài `Resource.Query(ctx, user)` luôn trả `404`.
3. **Kiểm quyền trước kiểm dữ liệu (`403` trước `422`):** gửi thân JSON sai quy tắc bằng tài khoản bị từ chối `CanCreate` hoặc `CanUpdate` phải nhận `403` mà không kích hoạt `Rules()`.
4. **Sửa một phần bằng `PATCH`:** chỉ gửi vài trường lên `PATCH` sẽ cập nhật đúng các cột đó và giữ nguyên dữ liệu cũ của các cột còn lại trong CSDL.
5. **Header bảo mật:** mọi phản hồi (kể cả `401`, `403`, `404`, `405`, `422`) đều có `Content-Security-Policy` kèm `frame-ancestors 'none'` và `X-Frame-Options: DENY`.

:::cards
- reference/http-contract | Schema v1 và hợp đồng HTTP | Tra cứu mẫu URI, thân JSON và mã trạng thái để viết kiểm thử.
- getting-started/shop-example | Ứng dụng mẫu Shop | Tham khảo trọn bộ feature test trong `go/examples/shop/tests/feature/`.
:::
