---
title: Header bảo mật và CSRF
navTitle: Header bảo mật và CSRF
description: Bộ Content Security Policy, header chống nhúng khung, cookie XSRF-TOKEN mã hoá của Laravel 13 và chốt kiểm tra đổi tài khoản trong bản PHP.
order: 92
---

Tinoleaf gắn middleware header bảo mật lên toàn bộ nhóm route dưới `{path}` (và cả lỗi phát sinh bên trong panel như `401`, `403` CSRF, `404`, `405`, `422`, `429`).

## Bộ header trên mọi phản hồi của panel {#bo-header}

```txt
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Cache-Control: no-store
```

- **Không script nội tuyến, không tải nguồn ngoài:** khung HTML không chứa `<script>` hay `<style>` nội tuyến; ảnh `->logo(...)` và `LoginHero` bắt buộc phục vụ từ cùng origin (`'self'`).
- **Tách riêng phản hồi JSON:** mọi endpoint `_schema`, `_rows`, `_records`, `_action`, `_relations`, `_widgets`, `_notifications` luôn trả JSON chuẩn kể cả khi ứng dụng có cài Inertia hoặc Livewire cho phần còn lại.

## Xử lý cookie CSRF của Laravel 13 {#csrf}

Middleware `VerifyCsrfToken` / `ValidateCsrfToken` của Laravel 13 đặt cookie `XSRF-TOKEN` đã mã hoá và tự giải mã khi kiểm tra header `X-XSRF-TOKEN`:

1. Ở các lệnh `POST`, `PATCH` và `DELETE`, bộ hiển thị chép nguyên giá trị đã giải mã URL của cookie `XSRF-TOKEN` sang header `X-XSRF-TOKEN` kèm `credentials: "same-origin"`.
2. Nếu gặp `403` (hoặc `419` được chuẩn hoá sang `403` kèm `X-CSRF-Error: token-mismatch`), bộ hiển thị gọi `GET {path}/_me` để làm mới cookie và chỉ thử lại một lần với lệnh đọc — lệnh ghi không bao giờ tự gửi lặp lại.

## Kiểm tra người dùng trước mỗi lệnh ghi {#kiem-tra-nguoi-dung-truoc-ghi}

Ngay trước mỗi lệnh `POST`, `PATCH` hoặc `DELETE` (trừ `_login` và `_logout`), bộ hiển thị gọi `GET {path}/_me`. Nếu một tab khác đã chuyển sang tài khoản người dùng khác, bộ hiển thị dừng ngay thao tác ghi và tải lại trang.

:::cards
- access/sign-in-and-sessions | Đăng nhập và giới hạn thử | Xem cơ chế xoay mã phiên và ba bộ đếm `RateLimiter` bảo vệ `_login`.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Đặc tả HTTP đầy đủ cho toàn bộ endpoint và mã trạng thái.
:::
