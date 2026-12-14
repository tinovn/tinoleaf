//! Ai được làm gì với `Category`: người quản trị.

use laravel::auth::policy;

use crate::models::{Category, User};

pub struct CategoryPolicy;

#[policy]
impl CategoryPolicy {
    pub fn view_any(user: &User) -> bool {
        user.is_admin
    }

    pub fn view(user: &User, _record: &Category) -> bool {
        user.is_admin
    }

    pub fn create(user: &User) -> bool {
        user.is_admin
    }

    pub fn update(user: &User, _record: &Category) -> bool {
        user.is_admin
    }

    pub fn delete(user: &User, _record: &Category) -> bool {
        user.is_admin
    }
}
