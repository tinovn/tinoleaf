---
title: Người dùng và quyền
navTitle: Tổng quan
sectionTitle: Người dùng và quyền
description: Chặn cổng vào panel bằng Access và LoginGuard, thực thi các policy auth.Ability mặc định từ chối và bảo vệ phiên quản trị ở mọi request Go.
order: 90
---

Tinoleaf bản Go bảo vệ khu quản trị qua ba lớp kế tiếp nhau: cổng kiểm tra vào panel (`Access` và `LoginGuard`), năm policy `auth.Ability[U]` bắt buộc trên từng resource và bộ header bảo mật gắn trên mọi phản hồi dưới đường dẫn panel.

## Cổng vào panel (`Access` và `LoginGuard`) {#cong-vao-panel}

{{go-snippet:admin-policy}}

- **`Access(auth.Ability[U])`:** bắt buộc trên mọi panel; quyết định ai được phép vào khu quản trị.
- **`LoginGuard(func(*U) bool)`:** kiểm tra trạng thái an toàn tài khoản (đã xác minh email, không bị khoá, cấm hoặc tạm ngưng). Lệnh `tinoleaf:install` tự đọc `models/user.go` để sinh điều kiện `LoginGuard` an toàn—bao gồm cả việc từ chối tài khoản đang bật xác thực hai bước vì Tinoleaf không đọc các cột xác thực hai bước riêng của ứng dụng; xác thực hai bước của Tinoleaf lưu ở bảng riêng và bật trên trang hồ sơ.
- **Kiểm tra trên mọi request:** Tinoleaf chạy cả `Access` lẫn `LoginGuard` ở mọi request đã đăng nhập chứ không chỉ lúc đăng nhập. Khoá tài khoản sẽ chặn ngay lập tức mọi phiên và cookie ghi nhớ đang mở bằng mã `403`.

## Policy trên từng resource {#policy-resource}

Sau khi qua cổng panel, mọi thao tác đọc và ghi trên từng resource đi qua năm hàm `auth.Ability[U]` (`CanViewAny`, `CanView`, `CanCreate`, `CanUpdate`, `CanDelete`) cùng phạm vi dòng `Query(ctx, user)`:

{{go-snippet:product-policy}}

:::cards
- access/sign-in-and-sessions | Đăng nhập và giới hạn thử | Luồng `_login` dựng sẵn, ba tầng `rate.Attempt` nguyên tử, lỗi `422` đồng nhất và lệnh `make:tinoleaf-user`.
- access/security-headers-and-csrf | Header bảo mật và CSRF | CSP chỉ `'self'`, chống nhúng khung, cookie `XSRF-TOKEN` mã hoá và kiểm tra đổi người dùng.
- access/profile-and-two-factor | Hồ sơ và xác thực hai bước | Đổi mật khẩu, mã từ ứng dụng xác thực, mã khôi phục, danh sách phiên và khung khu nhân viên.
- access/password-reset | Quên mật khẩu | Link đặt lại mật khẩu dùng một lần qua email, không lộ email nào có tài khoản, có giới hạn lượt.
- resources/authorization | Phân quyền resource | Chi tiết năm hàm `auth.Ability` của resource và cờ `_can` trên từng dòng.
:::
