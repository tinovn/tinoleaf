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
