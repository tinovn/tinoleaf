//! {{header}}

use crate::models::User;
{{admin_emails}}
pub struct AdminPolicy;

impl AdminPolicy {
    /// {{view_doc}}
    pub fn view_panel({{view_user}}: &User) -> bool {
{{view_body}}
    }

    /// {{guard_doc}}
    pub fn login_guard({{guard_user}}: &User) -> bool {
{{guard_body}}
    }
}
