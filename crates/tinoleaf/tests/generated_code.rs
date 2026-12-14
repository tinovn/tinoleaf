//! The files in `tests/generated/` (what `tinoleaf:install` and `make:tinoleaf-resource` write for the
//! Shop models) compile, and the panel they make passes `Panel::check()`.

#![allow(dead_code, reason = "generated code the test only compiles")]

#[path = "../src/commands/fixtures/category.rs"]
mod category_model;
#[path = "../src/commands/fixtures/customer.rs"]
mod customer_model;
#[path = "../src/commands/fixtures/order.rs"]
mod order_model;
#[path = "../src/commands/fixtures/product.rs"]
mod product_model;
#[path = "../src/commands/fixtures/promotion.rs"]
mod promotion_model;
#[path = "../src/commands/fixtures/user.rs"]
mod user_model;

mod models {
    use laravel::prelude::*;
    use serde::{Deserialize, Serialize};

    pub use crate::category_model::Category;
    pub use crate::customer_model::Customer;
    pub use crate::order_model::Order;
    pub use crate::product_model::Product;
    pub use crate::promotion_model::Promotion;
    pub use crate::user_model::User;

    #[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum)]
    #[serde(rename_all = "snake_case")]
    pub enum OrderStatus {
        New,
        Ship,
        Paid,
        Cancel,
        Refund,
    }
}

#[path = "generated/src/policies/admin.rs"]
mod admin_policy;
#[path = "generated/src/policies/category.rs"]
mod category_policy;
#[path = "generated/src/policies/customer.rs"]
mod customer_policy;
#[path = "generated/src/policies/order.rs"]
mod order_policy;
#[path = "generated/src/policies/product.rs"]
mod product_policy;
#[path = "generated/src/policies/promotion.rs"]
mod promotion_policy;

mod policies {
    pub use crate::admin_policy::AdminPolicy;
    pub use crate::category_policy::CategoryPolicy;
    pub use crate::customer_policy::CustomerPolicy;
    pub use crate::order_policy::OrderPolicy;
    pub use crate::product_policy::ProductPolicy;
    pub use crate::promotion_policy::PromotionPolicy;
    pub use crate::user_policy::UserPolicy;
}

#[path = "generated/src/policies/user.rs"]
mod user_policy;

#[path = "generated/src/admin/mod.rs"]
mod admin;
#[path = "generated/src/admin/resources/category.rs"]
mod category_resource;
#[path = "generated/src/admin/resources/customer.rs"]
mod customer_resource;
#[path = "generated/src/admin/resources/order.rs"]
mod order_resource;
#[path = "generated/src/admin/resources/product.rs"]
mod product_resource;
#[path = "generated/src/admin/resources/promotion.rs"]
mod promotion_resource;
#[path = "generated/src/admin/resources/user.rs"]
mod user_resource;

#[path = "generated/src/console/make_tinoleaf_user.rs"]
mod make_tinoleaf_user;

/// `make:tinoleaf-resource Customer` without `--generate`.
#[path = "generated/plain/customer.rs"]
mod plain_customer_resource;

#[test]
fn the_generated_panel_passes_its_checks() {
    let panel = admin::panel()
        .resource::<category_resource::CategoryResource>()
        .resource::<customer_resource::CustomerResource>()
        .resource::<order_resource::OrderResource>()
        .resource::<product_resource::ProductResource>()
        .resource::<promotion_resource::PromotionResource>()
        .resource::<user_resource::UserResource>();
    panel.check().unwrap();
}
