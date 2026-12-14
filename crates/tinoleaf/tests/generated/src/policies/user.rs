//! Ai được làm gì với `User`. Mặc định từ chối hết: sửa từng hàm trước khi dùng resource.

use laravel::auth::policy;

use crate::models::User;

pub struct UserPolicy;

#[policy]
impl UserPolicy {
    pub fn view_any(_user: &User) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn view(_user: &User, _record: &User) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn create(_user: &User) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn update(_user: &User, _record: &User) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn delete(_user: &User, _record: &User) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }
}
