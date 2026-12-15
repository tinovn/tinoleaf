//! Ai được làm gì với `Tag`: người quản trị.

use laravel::auth::policy;

use crate::models::{Tag, User};

pub struct TagPolicy;

#[policy]
impl TagPolicy {
    pub fn view_any(user: &User) -> bool {
        user.is_admin
    }

    pub fn view(user: &User, _record: &Tag) -> bool {
        user.is_admin
    }

    pub fn create(user: &User) -> bool {
        user.is_admin
    }

    pub fn update(user: &User, _record: &Tag) -> bool {
        user.is_admin
    }

    pub fn delete(user: &User, _record: &Tag) -> bool {
        user.is_admin
    }
}
