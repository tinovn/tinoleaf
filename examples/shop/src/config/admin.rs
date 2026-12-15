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
}

impl Admin {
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
