mod admin;
mod category;
mod customer;
mod order;
mod product;
mod staff;
mod tag;
mod warehouse;

pub use admin::AdminPolicy;
pub use category::CategoryPolicy;
pub use customer::CustomerPolicy;
pub use order::OrderPolicy;
pub use product::ProductPolicy;
pub use staff::StaffPolicy;
pub use tag::TagPolicy;
pub use warehouse::WarehousePolicy;
