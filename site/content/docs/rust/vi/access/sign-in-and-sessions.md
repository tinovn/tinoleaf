---
title: Đăng nhập và giới hạn thử
navTitle: Đăng nhập và giới hạn thử
description: Thứ tự xử lý đăng nhập dựng sẵn của Tinoleaf Rust, ba tầng giới hạn thử nguyên tử, phản hồi 422 đồng nhất, xoay mã phiên và lệnh make:tinoleaf-user.
order: 91
---

Tinoleaf tích hợp sẵn màn hình đăng nhập (vẽ trực tiếp từ `data-boot` trong khung HTML mà không cần mở `_schema` cho khách), kết nối với hai endpoint `POST {path}/_login` và `POST {path}/_logout`.

## Sáu bước thực thi của `_login` {#thu-tu-login}

`POST {path}/_login` kiểm tra thông tin đăng nhập theo đúng sáu bước chặt chẽ:

1. **Cắt khoảng trắng email:** bỏ khoảng trắng hai đầu; truy vấn tìm người dùng giữ nguyên hoa/thường như nhập, còn khoá bộ đếm chuyển về chữ thường. (Thiếu email hoặc mật khẩu sẽ trả `422` theo trường mà không trừ lượt thử.)
2. **Lấy lượt nguyên tử trên ba bộ đếm trước khi băm mật khẩu:** Tinoleaf gọi `laravel::rate_limit::attempt` **trước** bước kiểm mật khẩu để các request song song không lọt qua:
   - **Theo IP:** `20` lần / `15` phút (địa chỉ IPv6 gom theo dải `/64`).
   - **Theo email và IP kết hợp:** `5` lần / `15` phút—giống bộ khởi tạo của Laravel, giúp kẻ lạ chỉ biết email quản trị viên không dễ khoá tài khoản đó từ IP khác.
   - **Theo email trên mọi IP:** `50` lần / `60` phút nhằm chặn dò mật khẩu rải qua nhiều IP.
   Hết lượt ở bất kỳ bộ đếm nào sẽ trả ngay `429` kèm header `Retry-After` mà không kiểm mật khẩu.
3. **Kiểm mật khẩu không giữ phiên:** gọi `Auth::validate` để xác thực mật khẩu mà chưa mở phiên.
4. **Kiểm cổng panel:** chạy `access(user)` và `login_guard(user)`.
5. **Trả cùng một lỗi `422` cho mọi lý do từ chối:** sai email, sai mật khẩu hay bị chặn bởi `access`/`login_guard` đều trả chung một thông báo `422` và **không** gọi `logout()`—tránh làm mất phiên đang đăng nhập sẵn ở khu cửa hàng của cùng trình duyệt.
6. **Xoay mã phiên khi thành công:** đổi ID phiên mới, chỉ gắn cookie ghi nhớ khi `remember: true`, xoá hai bộ đếm gắn với email và trả `204`.

> [!WARNING]
> Bộ đếm đăng nhập lưu trong cache mặc định của ứng dụng. Khi chạy sau reverse proxy, bắt buộc cấu hình `trust_proxies` để mọi khách không bị gom chung vào IP `127.0.0.1`, đồng thời dùng cache dùng chung (`database` hoặc `redis`) khi chạy nhiều tiến trình.

## Tạo quản trị viên bằng `make:tinoleaf-user` {#tao-quan-tri-vien}

Khi model `User` khớp bộ khởi tạo, `tinoleaf:install` sinh sẵn `src/console/make_tinoleaf_user.rs`:

```sh
cargo run -- make:tinoleaf-user
```

Lệnh tự cắt khoảng trắng email, yêu cầu có ký tự `@`, bắt buộc mật khẩu dài ít nhất 12 ký tự, gắn `is_admin: true` cùng `email_verified_at: laravel::now()` và lưu mật khẩu đã băm.

:::cards
- access/password-reset | Quên mật khẩu | Link đặt lại mật khẩu dùng một lần qua email, không lộ email nào có tài khoản, có giới hạn lượt.
- access/security-headers-and-csrf | Header bảo mật và CSRF | Xem chi tiết CSP, header chống nhúng khung và cơ chế CSRF của panel.
- production | Triển khai production | Cấu hình `trust_proxies` và `CACHE_STORE` dùng chung trên máy chủ.
:::
