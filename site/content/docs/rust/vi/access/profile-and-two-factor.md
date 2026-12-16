---
title: Hồ sơ, xác thực hai bước và khu nhân viên
navTitle: Hồ sơ và xác thực hai bước
description: Bật trang hồ sơ của Tinoleaf Rust để đổi mật khẩu, bật xác thực hai bước bằng ứng dụng, xem và đăng xuất các phiên đăng nhập, cùng khung khu nhân viên có vai trò trong menu tài khoản.
order: 93
---

Trang hồ sơ ở `{path}/profile`, mở từ menu tài khoản. Người dùng tự đổi mật khẩu, bật xác thực hai bước bằng ứng dụng trên điện thoại và đăng xuất các thiết bị khác. Mọi thao tác làm yếu hoặc đặt lại bảo mật tài khoản đều hỏi lại mật khẩu hiện tại.

## Bật trang hồ sơ {#bat-trang-ho-so}

{{snippet:shop-profile}}

- **`Panel::profile(Profile::new())`:** bật trang hồ sơ với phần đổi mật khẩu. Kiểu người dùng phải là model có khoá chính là auth id, như `model::Users` của framework.
- **`.password_min_length(n)`:** độ dài tối thiểu của mật khẩu mới, từ 8 đến 128 ký tự, mặc định 12. Mật khẩu dài quá 72 byte bị từ chối (chữ có dấu tính 2 đến 3 byte).
- **`.two_factor(issuer)`:** bật xác thực hai bước; `issuer` là tên hiện trong ứng dụng xác thực, 1 đến 60 ký tự, không có dấu `:`.
- **`.sessions()`:** liệt kê các phiên đăng nhập. Chỉ hiện khi ứng dụng lưu phiên trong cơ sở dữ liệu (`SESSION_DRIVER=database`).

Lúc khởi động, Tinoleaf từ chối cấu hình sai (độ dài ngoài khoảng, `issuer` rỗng) và từ chối resource có slug `profile` khi panel có trang hồ sơ.

## Đổi mật khẩu {#doi-mat-khau}

`POST {path}/_profile/password` nhận mật khẩu hiện tại, mật khẩu mới và mật khẩu nhập lại. Sai mật khẩu hiện tại quá 5 lần trong 15 phút thì trả `429`. Đổi xong, phiên đang dùng nhận mã mới; các phiên khác và cookie ghi nhớ của người dùng bị đăng xuất.

## Xác thực hai bước {#xac-thuc-hai-buoc}

Tạo bảng lưu bằng một migration:

```rust check="create_table"
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tinoleaf::two_factor::create_table(tx).await
}
```

Khoá bí mật được mã hoá bằng `APP_KEY`; 8 mã khôi phục chỉ lưu bản băm.

- **Bật:** người dùng nhập mật khẩu, quét mã QR (máy chủ tự vẽ, không gọi dịch vụ bên ngoài) hoặc gõ khoá vào ứng dụng, nhập mã 6 số đầu tiên rồi lưu 8 mã khôi phục. Mã khôi phục chỉ hiện một lần.
- **Đăng nhập:** khi tài khoản đã bật, `_login` trả `200 {"two_factor_required": true}` thay cho `204` và chờ mã trong 5 phút. `POST {path}/_login/2fa` nhận mã 6 số (mỗi bước thời gian dùng một lần) hoặc một mã khôi phục (mỗi mã dùng một lần). Sai 5 lần theo tài khoản hoặc theo IP thì trả `429` và phải đăng nhập lại từ đầu.
- **Nhiều panel:** một phiên dùng chung cho mọi panel, nên khi một panel bật xác thực hai bước thì mọi panel cùng kiểu người dùng đều hỏi mã.
- **Mất điện thoại:** đăng nhập bằng một mã khôi phục. Mất cả mã khôi phục thì người quản trị máy chủ tắt giúp bằng `tinoleaf:reset-2fa <email hoặc id>`.

Trang hồ sơ hiện ứng dụng đã liên kết hay chưa và số mã khôi phục còn lại; nút "Tạo lại mã khôi phục" thay cả 8 mã.

## Phiên đăng nhập {#phien-dang-nhap}

Bảng phiên hiện thiết bị (trình duyệt và hệ điều hành), IP và lần hoạt động cuối của từng phiên, đánh dấu phiên hiện tại. Máy chủ không bao giờ gửi mã phiên ra ngoài. Nút "Đăng xuất các phiên khác" hỏi mật khẩu rồi đăng xuất mọi phiên và cookie ghi nhớ khác của người dùng.

## Khu nhân viên {#khu-nhan-vien}

```rust check="staff_area,environment_label,user_roles"
Panel::make("admin")
    .staff_area()
    .environment_label("Sản xuất")
    .user_roles(|user: &User| role_label(&user.role).map(str::to_owned))
```

- **`staff_area()`:** khung khu nhân viên, có huy hiệu "Nhân viên" trên thanh trên và trang đăng nhập.
- **`environment_label(..)`:** nhãn môi trường trên thanh trên, 1 đến 40 ký tự, như "Sản xuất" hoặc "Thử nghiệm".
- **`user_roles(..)`:** vai trò hiện trong menu tài khoản; trả `None` thì không hiện.

## Ví dụ Shop: bảng Nhân viên {#vi-du-shop}

Bảng Nhân viên của Shop chỉ chủ cửa hàng xem được. Thao tác "Khoá tài khoản" bắt buộc ghi lý do:

{{snippet:staff-lock-action}}

- `login_guard` của Shop từ chối tài khoản có `locked_at`, và Tinoleaf hỏi `login_guard` ở mọi request, nên phiên đang mở bị chặn ngay.
- Khoá xong, Shop xoá các phiên của tài khoản đó, nên mở khoá cũng không làm sống lại phiên cũ.
- `can_run` không cho ai tự khoá chính mình.

Demo công khai dùng chung tài khoản cho mọi khách. Shop bật trang hồ sơ cho cả hai panel (`/admin` và `/warehouse`), trừ khi đặt `DEMO_LOGINS` hoặc `WAREHOUSE_DEMO_LOGINS`: khi đó không có trang hồ sơ và nút khoá bị tắt: một khách đổi mật khẩu hay bật mã thì khách sau không vào được.
