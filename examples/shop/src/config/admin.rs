use laravel::config::Section;

#[derive(Debug, Clone, Section)]
pub struct Admin {
    #[env("ADMIN_PATH")]
    pub path: Option<String>,
    #[env("ASSET_PREFIX")]
    pub asset_prefix: Option<String>,
    /// Public demo only: `Label|email|password` entries joined by `;`, listed on the login page.
    #[env("DEMO_LOGINS")]
    pub demo_logins: Option<String>,
    /// Where the warehouse panel lives, such as `/rust/warehouse` behind a reverse proxy.
    #[env("WAREHOUSE_PATH")]
    pub warehouse_path: Option<String>,
    /// Public demo only: the accounts listed on the warehouse panel's login page, as `DEMO_LOGINS`.
    #[env("WAREHOUSE_DEMO_LOGINS")]
    pub warehouse_demo_logins: Option<String>,
}

impl Admin {
    /// Demo công khai: một trong hai panel liệt kê tài khoản dùng chung, nên không ai được khoá hay đổi cách
    /// đăng nhập của chúng.
    pub fn public_demo(&self) -> bool {
        [&self.demo_logins, &self.warehouse_demo_logins]
            .into_iter()
            .any(|logins| logins.as_deref().is_some_and(|l| !l.trim().is_empty()))
    }

    /// Đường dẫn panel đã bỏ dấu `/` cuối (mặc định `/admin`; nếu đặt `/` thì trả chuỗi rỗng).
    pub fn normalized_path(&self) -> String {
        let Some(raw) = self.path.as_deref().map(str::trim).filter(|s| !s.is_empty()) else {
            return "/admin".to_owned();
        };
        let trimmed = raw.trim_end_matches('/');
        if trimmed.is_empty() {
            String::new()
        } else if trimmed.starts_with('/') {
            trimmed.to_owned()
        } else {
            format!("/{trimmed}")
        }
    }
}
