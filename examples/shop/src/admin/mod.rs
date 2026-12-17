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
        .staff_area()
        .user_roles(|user: &User| resources::role_label(&user.role).map(str::to_owned))
        .database_notifications()
        .global_search_placeholder("Tìm đơn hàng, sản phẩm, khách hàng")
        .access(AdminPolicy::view_panel)
        .login_guard(AdminPolicy::login_guard)
        .navigation_group("Bán hàng")
        .resource::<resources::OrderResource>()
        .resource::<resources::CustomerResource>()
        .navigation_group("Hàng hoá")
        .resource::<resources::ProductResource>()
        .resource::<resources::TagResource>()
        // docs:start admin-cluster
        .cluster("cai-dat", "Cài đặt", Icon::Gear)
        .cluster_section("Hàng hoá")
        .resource::<resources::CategoryResource>()
        .cluster_section("Cửa hàng")
        .resource::<resources::StaffResource>()
        // docs:end
        .widget(dashboard::numbers())
        .widget(dashboard::revenue_chart())
        .widget(dashboard::latest_orders())
        .widget(dashboard::pending_orders())
}
// docs:end

/// Trang hồ sơ: đổi mật khẩu, xác thực hai bước bằng ứng dụng, các phiên đăng nhập. Không bật ở demo công
/// khai, vì khách dùng chung tài khoản: một người đổi mật khẩu hay bật mã thì người sau không vào được.
// docs:start shop-profile
pub fn profile() -> Profile {
    Profile::new().two_factor("Shop").sessions()
}
// docs:end
