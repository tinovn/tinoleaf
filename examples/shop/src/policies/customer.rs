//! Ai được làm gì với `Customer`: người quản trị.

use laravel::auth::policy;

use crate::models::{Customer, User};

pub struct CustomerPolicy;

#[policy]
impl CustomerPolicy {
    pub fn view_any(user: &User) -> bool {
        user.is_admin
    }

    pub fn view(user: &User, _record: &Customer) -> bool {
        user.is_admin
    }

    pub fn create(user: &User) -> bool {
        user.is_admin
    }

    pub fn update(user: &User, _record: &Customer) -> bool {
        user.is_admin
    }

    pub fn delete(user: &User, _record: &Customer) -> bool {
        user.is_admin
    }
}
