//! Nhân viên: chủ cửa hàng xem ai vào được các panel, khoá tài khoản (bắt buộc ghi lý do) và mở khoá.
//! Tạo người quản trị bằng `make:tinoleaf-user`; vai trò đổi trong cơ sở dữ liệu.

use laravel::auth::RememberToken;
use laravel::db::{self, Builder, col};
use laravel::model::update;
use laravel::time::Timestamp;
use tinoleaf::prelude::*;

use crate::config::admin::Admin;
use crate::models::User;
use crate::policies::StaffPolicy;

pub struct StaffResource;

/// Vai trò: giá trị lưu, nhãn, màu.
const ROLES: [(&str, &str, Color); 3] = [
    ("owner", "Chủ cửa hàng", Color::Success),
    ("manager", "Quản lý", Color::Info),
    ("kitchen", "Bếp & Kho", Color::Warning),
];

/// Nhãn của vai trò, cho bảng Nhân viên và menu tài khoản.
pub fn role_label(role: &str) -> Option<&'static str> {
    ROLES
        .iter()
        .find(|(value, _, _)| *value == role)
        .map(|(_, label, _)| *label)
}

/// Demo công khai dùng chung tài khoản: không cho khoá, để khách sau vẫn đăng nhập được.
fn public_demo() -> bool {
    laravel::config()
        .section::<Admin>()
        .demo_logins
        .as_deref()
        .is_some_and(|logins| !logins.trim().is_empty())
}

/// Dữ liệu hộp thoại "Khoá tài khoản".
#[laravel::input]
#[validate(authenticated)]
pub struct LockStaffInput {
    #[validate(required, min_length(5), max_length(500))]
    pub reason: String,
}

// docs:start staff-lock-action
fn lock_action() -> Action<User, User, TypedInput<LockStaffInput>> {
    Action::with_input::<LockStaffInput>("lock", "Khoá tài khoản")
        .icon(Icon::Lock)
        .color(Color::Danger)
        .confirm(
            "Khoá tài khoản",
            "Nhân viên bị đăng xuất khỏi mọi thiết bị và không đăng nhập được cho tới khi mở khoá.",
        )
        .confirm_label("Khoá tài khoản")
        .field(
            Textarea::make_untyped("reason")
                .label("Lý do khoá")
                .required()
                .max_length(500)
                .rows(3),
        )
        .can_run(|user, staff: &User| StaffPolicy::lock(user, staff) && !public_demo())
        .handle(|_ctx, mut staff: User, input: LockStaffInput| async move {
            update!(staff {
                locked_at: Some(laravel::now()),
                lock_reason: Some(input.reason.trim().to_owned()),
                remember_token: None::<RememberToken>,
            })
            .await?;
            // Mọi phiên của nhân viên đó kết thúc ngay, kể cả khi sau này mở khoá.
            db::table("sessions")
                .filter(col("user_id").eq(staff.id))
                .delete()
                .await?;
            Ok(ActionOutcome::warning(format!("Đã khoá tài khoản {}", staff.name)))
        })
}
// docs:end

fn unlock_action() -> Action<User, User> {
    Action::make("unlock", "Mở khoá")
        .icon(Icon::Key)
        .color(Color::Success)
        .confirm(
            "Mở khoá tài khoản?",
            "Nhân viên đăng nhập lại được bằng mật khẩu của mình.",
        )
        .can_run(|user, staff: &User| StaffPolicy::unlock(user, staff) && !public_demo())
        .handle(|_ctx, mut staff: User| async move {
            update!(staff {
                locked_at: None::<Timestamp>,
                lock_reason: None::<String>,
            })
            .await?;
            Ok(ActionOutcome::success(format!("Đã mở khoá tài khoản {}", staff.name)))
        })
}

impl Resource for StaffResource {
    type Model = User;
    type User = User;
    type CreateInput = NoStaffInput;
    type UpdateInput = NoStaffInput;

    const SLUG: &'static str = "staff";
    const ICON: Icon = Icon::Users;

    fn label() -> &'static str {
        "nhân viên"
    }

    fn plural_label() -> &'static str {
        "Nhân viên"
    }

    fn table(table: Table<User>) -> Table<User> {
        let role = ROLES.iter().fold(
            BadgeColumn::make(User::role).label("Vai trò"),
            |column, (value, label, color)| column.option(*value, *label, *color),
        );
        table
            .column(TextColumn::make(User::name).label("Họ tên").searchable().sortable())
            .column(TextColumn::make(User::email).label("Email").searchable())
            .column(role)
            .column(DateColumn::make(User::locked_at).label("Khoá lúc").sortable())
            .column(TextColumn::make(User::lock_reason).label("Lý do khoá"))
            .default_sort(User::name, SortDirection::Asc)
            .action(lock_action())
            .action(unlock_action())
    }

    fn form(form: Form<User>) -> Form<User> {
        form
    }

    fn query(_user: &User) -> Builder<User> {
        // Chỉ người vào được một panel: khách mua hàng không phải nhân viên.
        User::query().filter(User::is_admin.eq(true) | User::is_warehouse.eq(true))
    }

    fn can_view_any(user: &User) -> bool {
        StaffPolicy::view_any(user)
    }

    fn can_view(user: &User, _record: &User) -> bool {
        StaffPolicy::view_any(user)
    }

    fn can_create(_user: &User) -> bool {
        false
    }

    fn can_update(_user: &User, _record: &User) -> bool {
        false
    }

    fn can_delete(_user: &User, _record: &User) -> bool {
        false
    }

    async fn create(_input: NoStaffInput) -> laravel::Result<User> {
        Err(laravel::abort(403))
    }

    async fn update(_record: User, _input: NoStaffInput) -> laravel::Result<User> {
        Err(laravel::abort(403))
    }

    async fn delete(_record: User) -> laravel::Result<()> {
        Err(laravel::abort(403))
    }
}

/// Nhân viên không tạo hay sửa ở bảng này.
#[laravel::input(fills = User)]
#[validate(authenticated)]
pub struct NoStaffInput {}
