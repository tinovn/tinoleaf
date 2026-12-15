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
