---
title: Header bảo mật và CSRF
navTitle: Header bảo mật và CSRF
description: Bộ Content Security Policy, header chống nhúng khung, cơ chế cookie XSRF-TOKEN mã hoá và chốt kiểm tra đổi tài khoản trong bản Go.
order: 92
---

Tinoleaf gắn middleware header bảo mật ở đầu cả `m.Web` lẫn `m.Global` (lọc theo `{path}`) và đăng ký nhóm route panel với `.Without(inertia.Middleware{}).JSON()`. Nhờ đó mọi khung HTML, phản hồi JSON và cả lỗi từ framework (`401`, `403` CSRF, `404`, `405`, `422`, `429`) dưới `{path}` đều có đủ header bảo mật.

## Bộ header trên mọi phản hồi của panel {#bo-header}

```txt
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Cache-Control: no-store
```

- **Không script nội tuyến, không tải nguồn ngoài:** khung HTML không chứa `<script>` hay `<style>` nội tuyến; ảnh `.Logo(..)` bắt buộc phục vụ từ cùng origin (`'self'`).
- **Tách hoàn toàn khỏi Inertia của ứng dụng:** `.Without(inertia.Middleware{}).JSON()` đảm bảo mọi phản hồi dữ liệu và lỗi của panel luôn ở dạng JSON chuẩn, không bị middleware Inertia chuyển hướng.

## Xử lý cookie CSRF mã hoá của Laravel Go {#csrf}

`EncryptCookies` của Laravel Go mã hoá cookie `XSRF-TOKEN`, và `ValidateCSRFToken` tự giải mã khi kiểm tra header `X-XSRF-TOKEN`:

1. Ở các lệnh `POST`, `PATCH` và `DELETE`, renderer chép nguyên giá trị đã giải mã URL của cookie `XSRF-TOKEN` sang header `X-XSRF-TOKEN` kèm `credentials: "same-origin"`.
2. Nếu gặp `403` kèm `X-CSRF-Error: token-mismatch`, renderer gọi `GET {path}/_me` để làm mới cookie và chỉ thử lại một lần với lệnh đọc—lệnh ghi không bao giờ tự gửi lặp lại.

## Kiểm tra người dùng trước mỗi lệnh ghi {#kiem-tra-nguoi-dung-truoc-ghi}

Do trình duyệt luôn gửi `Sec-Fetch-Site: same-origin` trên `fetch` cùng nguồn, renderer gọi `GET {path}/_me` ngay trước mỗi lệnh `POST`, `PATCH` hoặc `DELETE` (trừ `_login` và `_logout`). Nếu một tab khác đã đổi sang tài khoản người dùng khác, renderer dừng ngay thao tác ghi và tải lại trang.

:::cards
- access/sign-in-and-sessions | Đăng nhập và giới hạn thử | Xem cơ chế xoay mã phiên và ba bộ đếm bảo vệ `_login`.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Đặc tả HTTP đầy đủ cho toàn bộ endpoint và mã trạng thái.
:::
