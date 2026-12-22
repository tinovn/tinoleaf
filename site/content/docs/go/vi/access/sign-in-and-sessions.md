---
title: Đăng nhập và giới hạn thử
navTitle: Đăng nhập và giới hạn thử
description: Thứ tự xử lý đăng nhập dựng sẵn của Tinoleaf Go, ba tầng giới hạn thử rate.Attempt nguyên tử, phản hồi 422 đồng nhất, xoay mã phiên và lệnh make:tinoleaf-user.
order: 91
---

Tinoleaf cung cấp sẵn màn hình đăng nhập (vẽ trực tiếp từ `data-boot` trong khung HTML mà không mở `_schema` cho khách), kết nối với `POST {path}/_login` và `POST {path}/_logout`.

## Sáu bước thực thi của `_login` {#thu-tu-login}

`POST {path}/_login` xử lý thông tin đăng nhập theo sáu bước chặt chẽ:

1. **Cắt khoảng trắng email:** bỏ khoảng trắng hai đầu; truy vấn tìm người dùng giữ nguyên hoa/thường như gõ, còn khoá bộ đếm chuyển về chữ thường. (Thiếu email hoặc mật khẩu sẽ trả `422` theo trường mà không tính lượt thử.)
2. **Lấy lượt nguyên tử trên ba bộ đếm trước khi kiểm mật khẩu:** Tinoleaf gọi `rate.Attempt` của `go.laravel.com/rate` **trước** bước kiểm mật khẩu:
   - **Theo IP:** `20` lần / `15` phút (địa chỉ IPv6 gom theo dải `/64`).
   - **Theo email và IP kết hợp:** `5` lần / `15` phút—giúp kẻ lạ chỉ biết email quản trị viên không khoá được chủ tài khoản ở IP khác.
   - **Theo email trên mọi IP:** `50` lần / `60` phút.
   Hết lượt ở bất kỳ bộ đếm nào sẽ trả ngay `429` kèm header `Retry-After` mà không băm mật khẩu.
3. **Kiểm mật khẩu không giữ phiên:** gọi `auth.Validate` mà chưa mở phiên.
4. **Kiểm cổng panel:** chạy `Access` (nếu phát sinh lỗi hệ thống sẽ report và trả cùng `422`) cùng `LoginGuard`.
5. **Trả cùng một lỗi `422` cho mọi lý do từ chối:** sai email, sai mật khẩu hay bị chặn bởi `Access`/`LoginGuard` đều trả chung một thông báo `422` và không làm mất phiên sẵn có ở khu cửa hàng.
6. **Xoay mã phiên khi thành công:** gọi `auth.Login(r, user, remember)` (đổi ID phiên mới, chỉ đặt cookie `remember_web` khi `remember: true`), xoá hai bộ đếm gắn với email và trả `204`.

> [!WARNING]
> Bộ đếm đăng nhập nằm ở cache mặc định (`config.Cache.Store`). Sau reverse proxy, bắt buộc cấu hình `m.Proxies` để mọi khách không dùng chung IP `127.0.0.1`, đồng thời chọn cache dùng chung (`database` hoặc `redis`) khi chạy nhiều tiến trình.

## Tạo quản trị viên bằng `make:tinoleaf-user` {#tao-quan-tri-vien}

Khi `models.User` khớp bộ khởi tạo, `tinoleaf:install` sinh sẵn `commands/make_tinoleaf_user.go`:

```sh
go run . make:tinoleaf-user
```

Lệnh cắt khoảng trắng email, đòi có `@`, kiểm tra mật khẩu tối thiểu 12 ký tự Unicode (`utf8.RuneCountInString`), băm bằng `hash.Make`, đặt `IsAdmin: true` cùng `EmailVerifiedAt` và tạo bản ghi người dùng.

:::cards
- access/password-reset | Quên mật khẩu | Link đặt lại mật khẩu dùng một lần qua email, không lộ email nào có tài khoản, có giới hạn lượt.
- access/security-headers-and-csrf | Header bảo mật và CSRF | Xem chi tiết CSP, header chống nhúng khung và cookie CSRF mã hoá.
- production | Triển khai production | Cấu hình `m.Proxies` và `CACHE_STORE` dùng chung trên máy chủ.
:::
