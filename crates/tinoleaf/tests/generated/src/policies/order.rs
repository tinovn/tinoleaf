//! Ai được làm gì với `Order`. Mặc định từ chối hết: sửa từng hàm trước khi dùng resource.

use laravel::auth::policy;

use crate::models::{Order, User};

pub struct OrderPolicy;

#[policy]
impl OrderPolicy {
    pub fn view_any(_user: &User) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn view(_user: &User, _record: &Order) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn create(_user: &User) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn update(_user: &User, _record: &Order) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn delete(_user: &User, _record: &Order) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }
}
