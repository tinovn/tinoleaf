//! Ai được làm gì với `Product`. Mặc định từ chối hết: sửa từng hàm trước khi dùng resource.

use laravel::auth::policy;

use crate::models::{Product, User};

pub struct ProductPolicy;

#[policy]
impl ProductPolicy {
    pub fn view_any(_user: &User) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn view(_user: &User, _record: &Product) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn create(_user: &User) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn update(_user: &User, _record: &Product) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn delete(_user: &User, _record: &Product) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }
}
