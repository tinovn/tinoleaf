//! Panel Bếp & Kho: đơn cần chuẩn bị và tồn kho, cho nhân viên bếp, kho và người quản trị.

pub mod resources;

use tinoleaf::prelude::*;

use crate::models::User;
use crate::policies::WarehousePolicy;

// docs:start warehouse-panel
pub fn panel() -> Panel<User> {
    Panel::make("warehouse")
        .path("/warehouse")
        .brand("Bếp & Kho")
        .brand_color("#0f766e")
        .locale(Locale::Vi)
        .access(WarehousePolicy::view_panel)
        .login_guard(WarehousePolicy::login_guard)
        .resource::<resources::PreparingOrderResource>()
        .resource::<resources::StockResource>()
}
// docs:end
