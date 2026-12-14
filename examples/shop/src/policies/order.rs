//! Ai được làm gì với `Order`: người quản trị.

use laravel::auth::policy;

use crate::models::{Order, User};

pub struct OrderPolicy;

#[policy]
impl OrderPolicy {
    pub fn view_any(user: &User) -> bool {
        user.is_admin
    }

    pub fn view(user: &User, _record: &Order) -> bool {
        user.is_admin
    }

    pub fn create(user: &User) -> bool {
        user.is_admin
    }

    pub fn update(user: &User, _record: &Order) -> bool {
        user.is_admin
    }

    pub fn delete(user: &User, _record: &Order) -> bool {
        user.is_admin
    }
}
