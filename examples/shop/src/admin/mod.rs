//! Panel quản trị: Tinoleaf vẽ từ các khai báo này. Thêm resource bằng make:tinoleaf-resource.

pub mod dashboard;
pub mod resources;

use tinoleaf::prelude::*;

use crate::models::User;
use crate::policies::AdminPolicy;

// docs:start panel
pub fn panel() -> Panel<User> {
    Panel::make("admin")
        .path("/admin")
        .brand("Shop")
        .locale(Locale::Vi)
        .database_notifications()
        .global_search_placeholder("Tìm đơn hàng, sản phẩm, khách hàng")
        .access(AdminPolicy::view_panel)
        .login_guard(AdminPolicy::login_guard)
        .navigation_group("Bán hàng")
        .resource::<resources::OrderResource>()
        .resource::<resources::CustomerResource>()
        .navigation_group("Hàng hoá")
        .resource::<resources::ProductResource>()
        .resource::<resources::CategoryResource>()
        .resource::<resources::TagResource>()
        .widget(dashboard::numbers())
        .widget(dashboard::revenue_chart())
        .widget(dashboard::latest_orders())
}
// docs:end
