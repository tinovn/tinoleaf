use laravel::auth::{Authenticatable, RememberToken};
use laravel::hash::PasswordHash;
use laravel::model::{Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

#[model]
#[derive(Authenticatable)]
pub struct User {
    pub id: u64,
    pub name: String,
    pub email: String,
    pub email_verified_at: Option<Timestamp>,
    #[serde(skip)]
    pub password: PasswordHash,
    #[default]
    pub is_admin: bool,
    /// Nhân viên bếp và kho: chỉ vào panel `/warehouse`.
    #[default]
    pub is_warehouse: bool,
    /// Vai trò hiện ở menu tài khoản và bảng Nhân viên: `owner`, `manager` hoặc `kitchen`.
    #[default]
    pub role: String,
    /// Lúc chủ cửa hàng khoá tài khoản: không đăng nhập được, mọi phiên đã bị đăng xuất.
    #[default]
    pub locked_at: Option<Timestamp>,
    /// Lý do chủ cửa hàng ghi khi khoá.
    #[default]
    pub lock_reason: Option<String>,
    #[serde(skip)]
    pub remember_token: Option<RememberToken>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[factory(User)]
pub struct UserFactory;

impl UserFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<User> {
        create!(User {
            name: fake.name(),
            email: fake.unique().email(),
            email_verified_at: laravel::now(),
            password: "password",
        })
    }

    pub fn unverified(self) -> Self {
        self.state(|user, _| user.email_verified_at(None::<Timestamp>))
    }
}
