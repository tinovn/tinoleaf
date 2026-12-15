//! Ai được vào panel Bếp & Kho, và làm gì ở đó.

use crate::models::User;

// docs:start warehouse-policy
pub struct WarehousePolicy;

impl WarehousePolicy {
    /// Nhân viên bếp và kho, và người quản trị.
    pub fn view_panel(user: &User) -> bool {
        user.is_admin || user.is_warehouse
    }

    /// Từ chối tài khoản chưa xác minh email, như panel quản trị.
    pub fn login_guard(user: &User) -> bool {
        user.email_verified_at.is_some()
    }
}
// docs:end
