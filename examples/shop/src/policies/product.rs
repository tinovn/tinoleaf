//! Ai được làm gì với `Product`: người quản trị.

use laravel::auth::policy;

use crate::models::{Product, User};

// docs:start product-policy
pub struct ProductPolicy;

#[policy]
impl ProductPolicy {
    pub fn view_any(user: &User) -> bool {
        user.is_admin
    }

    pub fn view(user: &User, _record: &Product) -> bool {
        user.is_admin
    }

    pub fn create(user: &User) -> bool {
        user.is_admin
    }

    pub fn update(user: &User, _record: &Product) -> bool {
        user.is_admin
    }

    pub fn delete(user: &User, _record: &Product) -> bool {
        user.is_admin
    }

    pub fn restore(user: &User, _record: &Product) -> bool {
        user.is_admin
    }

    pub fn force_delete(user: &User, _record: &Product) -> bool {
        user.is_admin
    }
}
// docs:end
