//! Panel quản trị: Tinoleaf vẽ từ các khai báo này. Thêm resource bằng make:tinoleaf-resource.

mod dashboard;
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
        .access(AdminPolicy::view_panel)
        .login_guard(AdminPolicy::login_guard)
        .resource::<resources::CategoryResource>()
        .resource::<resources::ProductResource>()
        .resource::<resources::CustomerResource>()
        .resource::<resources::OrderResource>()
        .widget(dashboard::numbers())
        .widget(dashboard::latest_orders())
}
// docs:end
