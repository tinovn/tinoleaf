//! Ai được vào panel quản trị. Không đọc biến môi trường: quyền nằm trong mã.

use crate::models::User;

// docs:start admin-policy
pub struct AdminPolicy;

impl AdminPolicy {
    /// Người có `is_admin` vào được panel.
    pub fn view_panel(user: &User) -> bool {
        user.is_admin
    }

    /// Từ chối tài khoản chưa xác minh email. Tinoleaf hỏi khi đăng nhập và ở mọi request.
    pub fn login_guard(user: &User) -> bool {
        user.email_verified_at.is_some()
    }
}
// docs:end
