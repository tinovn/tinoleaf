//! `make:tinoleaf-user`: tạo người dùng vào được panel quản trị.

use laravel::console::{Console, command};
use laravel::model::create;

use crate::models::User;

/// Tạo người dùng quản trị, vai trò chủ cửa hàng (xem bảng Nhân viên, khoá và mở khoá tài khoản).
#[command("make:tinoleaf-user")]
pub async fn make_tinoleaf_user(console: &mut Console) -> laravel::Result<()> {
    let name = console.ask("Tên").required(true).await?;
    // The panel's login trims the email it is given, so the stored one is trimmed too.
    let email = console
        .ask("Email")
        .required(true)
        .validate(|email: &String| {
            if email.trim().contains('@') {
                Ok(())
            } else {
                Err("Nhập một địa chỉ email.")
            }
        })
        .await?;
    let email = email.trim().to_owned();
    let password = console
        .password("Mật khẩu")
        .required(true)
        .validate(|password: &String| {
            if password.chars().count() >= 12 {
                Ok(())
            } else {
                Err("Mật khẩu cần ít nhất 12 ký tự.")
            }
        })
        .await?;
    create!(User {
        name: &name,
        email: &email,
        password: &password,
        is_admin: true,
        role: "owner",
        email_verified_at: laravel::now(),
    })
    .await?;
    console.success("Đã tạo người dùng quản trị.");
    Ok(())
}
