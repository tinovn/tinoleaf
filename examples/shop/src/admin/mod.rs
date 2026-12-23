//! Panel quản trị: Tinoleaf vẽ từ các khai báo này. Thêm resource bằng make:tinoleaf-resource.

pub mod dashboard;
pub mod resources;
pub mod shift_log;
pub mod shift_ops;

use tinoleaf::prelude::*;

use crate::models::User;
use crate::policies::AdminPolicy;

// docs:start panel
pub fn panel() -> Panel<User> {
    Panel::make("admin")
        .path("/admin")
        .brand("Shop")
        .appearance(Appearance::make().user_choice())
        .locale(Locale::Vi)
        .staff_area()
        .compact_topbar()
        .login_hero(
            LoginHero::new("/login-hero.svg")
                .label("Không gian cửa hàng")
                .title("Quản lý đơn hàng và hàng hoá tại một nơi.")
                .text("Theo dõi doanh thu, tồn kho và đơn cần xử lý theo từng cửa hàng."),
        )
        .context_picker(ContextPicker::new("Cửa hàng làm việc", "/shop/working-store"))
        .user_roles(|user: &User| resources::role_label(&user.role).map(str::to_owned))
        .database_notifications()
        .table_preferences()
        .saved_views(SavedViews::make().can_share(|user: &User| user.is_admin))
        .global_search_placeholder("Tìm đơn hàng, sản phẩm, khách hàng")
        .access(AdminPolicy::view_panel)
        .login_guard(AdminPolicy::login_guard)
        .navigation_group("Bán hàng")
        .resource::<resources::OrderResource>()
        .resource::<resources::CustomerResource>()
        .custom_page(shift_ops::shift_ops_page())
        .tabs("so-ca", "Sổ ca", Icon::Doc)
        .custom_page(shift_log::shift_note_page())
        .custom_page(shift_log::delivering_page())
        .end_tabs()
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
        // docs:start dashboard-period
        .dashboard_period(
            DashboardPeriod::standard()
                .default_period(PeriodKind::Days30)
                .allow_custom()
                .allow_compare()
                .default_compare()
                .max_days(366),
        )
        // docs:end
        .widget(dashboard::numbers())
        .widget(dashboard::revenue_chart())
        .widget(dashboard::orders_by_status())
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

/// Quên mật khẩu trên trang đăng nhập: liên kết đặt lại gửi qua thư, dựng từ `APP_URL`. Khi chạy thử,
/// `MAIL_MAILER=log` ghi thư vào nhật ký thay vì gửi đi. Không bật ở demo công khai, như trang hồ sơ.
// docs:start shop-password-reset
pub fn password_reset() -> PasswordReset<User> {
    PasswordReset::make().ttl_minutes(60)
}
// docs:end
