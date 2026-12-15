//! Ai được làm gì với `Promotion`. Mặc định từ chối hết: sửa từng hàm trước khi dùng resource.

use laravel::auth::policy;

use crate::models::{Promotion, User};

pub struct PromotionPolicy;

#[policy]
impl PromotionPolicy {
    pub fn view_any(_user: &User) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn view(_user: &User, _record: &Promotion) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn create(_user: &User) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn update(_user: &User, _record: &Promotion) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn delete(_user: &User, _record: &Promotion) -> bool {
        // TODO(tinoleaf): cho phép ai? Ví dụ: user.is_admin
        false
    }

    pub fn restore(_user: &User, _record: &Promotion) -> bool {
        // TODO(tinoleaf): cho phép ai khôi phục từ thùng rác?
        false
    }

    pub fn force_delete(_user: &User, _record: &Promotion) -> bool {
        // TODO(tinoleaf): cho phép ai? Xoá vĩnh viễn không lấy lại được.
        false
    }
}
