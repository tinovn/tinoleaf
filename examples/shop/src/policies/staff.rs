//! Ai được xem bảng Nhân viên và khoá, mở khoá tài khoản: chủ cửa hàng.

use crate::models::User;

pub struct StaffPolicy;

impl StaffPolicy {
    /// Người quản trị có vai trò `owner`.
    pub fn view_any(user: &User) -> bool {
        user.is_admin && user.role == "owner"
    }

    /// Khoá được tài khoản khác đang mở; không ai tự khoá chính mình.
    pub fn lock(user: &User, staff: &User) -> bool {
        Self::view_any(user) && staff.id != user.id && staff.locked_at.is_none()
    }

    pub fn unlock(user: &User, staff: &User) -> bool {
        Self::view_any(user) && staff.locked_at.is_some()
    }
}
