//! `make:tinoleaf-user`: tạo người dùng vào được panel quản trị.

use laravel::console::{Console, command};
use laravel::model::create;

use crate::models::User;

/// Tạo người dùng quản trị.
#[command("make:tinoleaf-user")]
pub async fn make_tinoleaf_user(console: &mut Console) -> laravel::Result<()> {
    let name = console.ask("Tên").required(true).await?;
    let email = console.ask("Email").required(true).await?;
    let password = console.password("Mật khẩu").required(true).await?;
    create!(User {
        name: &name,
        email: &email,
        password: &password,
        is_admin: true,
        email_verified_at: laravel::now(),
    })
    .await?;
    console.success("Đã tạo người dùng quản trị.");
    Ok(())
}
