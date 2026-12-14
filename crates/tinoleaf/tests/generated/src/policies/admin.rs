//! Ai được vào panel quản trị. Không đọc biến môi trường: quyền nằm trong mã.

use crate::models::User;

pub struct AdminPolicy;

impl AdminPolicy {
    /// Người có `is_admin` vào được panel.
    pub fn view_panel(user: &User) -> bool {
        user.is_admin
    }

    /// Từ chối tài khoản bị khoá, đã bật 2FA (Tinoleaf 0.1 chưa có bước 2FA), chưa xác minh email. Tinoleaf hỏi khi đăng nhập và ở mọi request.
    pub fn login_guard(user: &User) -> bool {
        !user.is_locked && user.two_factor_secret.is_none() && user.email_verified_at.is_some()
    }
}
