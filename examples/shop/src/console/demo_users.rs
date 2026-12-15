//! `shop:demo-users`: người dùng mẫu cho test e2e của panel, chỉ ở máy dev và khi test.

use laravel::config::app::Environment;
use laravel::console::{Console, command};
use laravel::model::create;

use crate::models::User;

/// Tạo `admin@example.com` và `admin2@example.com` (vào được hai panel), `kho@example.com` (chỉ vào panel
/// Bếp & Kho) và `user@example.com` (không vào được panel nào),
/// cùng mật khẩu đọc từ `SHOP_ADMIN_PASSWORD`.
#[command("shop:demo-users")]
pub async fn demo_users(console: &mut Console) -> laravel::Result<u8> {
    let environment = &laravel::config().app.env;
    if !matches!(environment, Environment::Local | Environment::Testing) {
        console.error("Chỉ chạy được khi APP_ENV là local hoặc testing.");
        return Ok(1);
    }
    let Some(password) = std::env::var("SHOP_ADMIN_PASSWORD")
        .ok()
        .filter(|password| password.len() >= 12)
    else {
        console.error("Đặt SHOP_ADMIN_PASSWORD, ít nhất 12 ký tự.");
        return Ok(1);
    };

    for (email, name, is_admin, is_warehouse) in [
        ("admin@example.com", "Quản trị Shop", true, false),
        ("admin2@example.com", "Quản trị thứ hai", true, false),
        ("kho@example.com", "Nhân viên kho", false, true),
        ("user@example.com", "Người dùng Shop", false, false),
    ] {
        User::update_or_create(
            User::email.eq(email),
            create!(User {
                name,
                password: &password,
                is_admin,
                is_warehouse,
                email_verified_at: laravel::now(),
                ..
            }),
        )
        .await?;
    }
    super::demo_notifications::seed_for_email("admin@example.com").await?;
    console.success("Đã tạo admin@example.com, admin2@example.com, kho@example.com và user@example.com.");
    Ok(0)
}
