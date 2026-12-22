---
title: Người dùng và quyền
navTitle: Tổng quan
sectionTitle: Người dùng và quyền
description: Chặn cổng vào panel bằng access và login_guard, thực thi policy mặc định từ chối trên từng resource và bảo vệ phiên quản trị ở mọi request Rust.
order: 90
---

Tinoleaf bảo vệ khu quản trị qua ba lớp kế tiếp nhau: cổng kiểm tra vào panel (`access` và `login_guard`), năm hàm phân quyền bắt buộc trên từng resource và bộ header bảo mật gắn trên mọi phản hồi dưới đường dẫn panel.

## Cổng vào panel (`access` và `login_guard`) {#cong-vao-panel}

{{snippet:admin-policy}}

- **`access(fn(&U) -> bool)`:** bắt buộc trên mọi panel; quyết định ai là người quản trị được phép dùng panel (`view_panel`).
- **`login_guard(fn(&U) -> bool)`:** thực thi các điều kiện an toàn tài khoản của riêng ứng dụng (đã xác minh email, không bị khoá, cấm hoặc tạm ngưng). Lệnh `tinoleaf:install` tự đọc `src/models/user.rs` bằng `syn` để sinh điều kiện `login_guard` an toàn—bao gồm cả việc từ chối tài khoản đang bật xác thực hai bước (`two_factor_secret` hoặc `two_factor_confirmed_at`) vì Tinoleaf không đọc các cột xác thực hai bước riêng của ứng dụng; xác thực hai bước của Tinoleaf lưu ở bảng riêng và bật trên trang hồ sơ.
- **Kiểm tra trên mọi request:** middleware `PanelAccess` gọi cả `access` lẫn `login_guard` ở mọi request đã đăng nhập chứ không chỉ lúc đăng nhập. Khoá tài khoản hoặc gỡ cờ quản trị sẽ chặn ngay lập tức mọi phiên và cookie ghi nhớ đang mở bằng mã `403`.

## Policy trên từng resource {#policy-resource}

Sau khi qua cổng panel, mọi thao tác đọc và ghi trên từng resource tiếp tục đi qua năm hàm quyền (`can_view_any`, `can_view`, `can_create`, `can_update`, `can_delete`) cùng phạm vi dòng `query(user)`:

{{snippet:product-policy}}

:::cards
- access/sign-in-and-sessions | Đăng nhập và giới hạn thử | Luồng `_login` dựng sẵn, ba tầng bộ đếm nguyên tử, lỗi `422` đồng nhất và lệnh `make:tinoleaf-user`.
- access/security-headers-and-csrf | Header bảo mật và CSRF | CSP chỉ `'self'`, chống nhúng khung, cơ chế cookie CSRF và kiểm tra đổi người dùng.
- access/profile-and-two-factor | Hồ sơ và xác thực hai bước | Đổi mật khẩu, mã từ ứng dụng xác thực, mã khôi phục, danh sách phiên và khung khu nhân viên.
- access/password-reset | Quên mật khẩu | Link đặt lại mật khẩu dùng một lần qua email, không lộ email nào có tài khoản, có giới hạn lượt.
- resources/authorization | Phân quyền resource | Chi tiết năm hàm phân quyền của resource và cờ `_can` trên từng dòng.
:::
