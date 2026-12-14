//! Resource của panel.

mod category;
mod customer;
mod order;
mod product;

pub use category::CategoryResource;
pub use customer::CustomerResource;
pub use order::{OrderResource, status_badge};
pub use product::ProductResource;
