//! Resource của panel.

mod category;
mod customer;
mod order;
mod product;
mod staff;
mod tag;

pub use category::CategoryResource;
pub use customer::CustomerResource;
pub use order::{OrderResource, customer_order_form, status_badge};
pub use product::ProductResource;
pub use staff::{StaffResource, role_label};
pub use tag::TagResource;
