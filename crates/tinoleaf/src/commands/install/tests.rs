use super::install_files;
use crate::commands::Lang;
use crate::commands::model_parser::{ModelInfo, parse};

fn code(text: &str) -> String {
    text.lines()
        .filter(|line| !line.trim_start().starts_with("//"))
        .collect::<Vec<_>>()
        .join("\n")
}

fn user(source: &str) -> ModelInfo {
    parse(source, Some("User")).unwrap()
}

const STARTER_USER: &str = r#"
    #[model]
    #[derive(Authenticatable)]
    pub struct User {
        pub id: u64,
        pub name: String,
        pub email: String,
        pub email_verified_at: Option<Timestamp>,
        #[serde(skip)]
        pub password: PasswordHash,
        #[serde(skip)]
        pub remember_token: Option<RememberToken>,
        pub created_at: Timestamp,
        pub updated_at: Timestamp,
    }
"#;

#[test]
fn view_panel_never_reads_the_environment() {
    let with_flag = install_files(
        "/admin",
        "Shop",
        Some(&user(include_str!("../fixtures/user.rs"))),
        Lang::Vi,
    );
    let with_emails = install_files("/admin", "Shop", Some(&user(STARTER_USER)), Lang::En);
    let unknown = install_files("/admin", "Shop", None, Lang::Vi);
    for files in [&with_flag, &with_emails, &unknown] {
        let policy = code(&files.admin_policy);
        assert!(!policy.contains("env"), "{policy}");
        assert!(!policy.contains("std::"), "{policy}");
    }
    assert!(with_flag.admin_policy.contains("        user.is_admin\n"));
    assert!(with_emails.admin_policy.contains("const ADMIN_EMAILS: &[&str] = &[];"));
    assert!(
        with_emails
            .admin_policy
            .contains("ADMIN_EMAILS.contains(&user.email.as_str())")
    );
    assert!(
        unknown
            .admin_policy
            .contains("pub fn view_panel(_user: &User) -> bool {\n        // TODO(tinoleaf)")
    );
    assert!(unknown.admin_policy.contains("        false\n"));
}

#[test]
fn login_guard_follows_the_fields_the_user_has() {
    let full = install_files(
        "/admin",
        "Shop",
        Some(&user(include_str!("../fixtures/user.rs"))),
        Lang::Vi,
    );
    assert!(
        full.admin_policy.contains(
            "        !user.is_locked\n            && user.two_factor_secret.is_none()\n            && \
             user.email_verified_at.is_some()\n"
        ),
        "{}",
        full.admin_policy
    );
    let starter = install_files("/admin", "Shop", Some(&user(STARTER_USER)), Lang::Vi);
    assert!(
        starter
            .admin_policy
            .contains("pub fn login_guard(user: &User) -> bool {\n        user.email_verified_at.is_some()\n")
    );
    let bare = user("#[model] pub struct User { pub id: u64, pub name: String, pub email: String }");
    let bare = install_files("/admin", "Shop", Some(&bare), Lang::En);
    assert!(bare.admin_policy.contains("pub fn login_guard(_user: &User) -> bool {"));
    assert!(bare.admin_policy.contains("        true\n"));
    assert!(
        bare.warnings
            .iter()
            .any(|warning| warning.contains("login_guard lets everyone through"))
    );
    // A flag that is optional does not match: the guard would not compile.
    let odd = user("#[model] pub struct User { pub id: u64, pub email: String, pub is_locked: Option<bool> }");
    let odd = install_files("/admin", "Shop", Some(&odd), Lang::Vi);
    assert!(!odd.admin_policy.contains("is_locked"));
}

#[test]
fn make_user_is_written_only_for_a_starter_user() {
    let starter = install_files("/admin", "Shop", Some(&user(STARTER_USER)), Lang::Vi);
    let make_user = starter.make_user.expect("the starter's User");
    assert!(make_user.contains("email_verified_at: laravel::now(),"));
    assert!(make_user.contains("Thêm {email} vào ADMIN_EMAILS"));
    assert!(!make_user.contains("is_admin"));

    let shop = user(
        "#[model] pub struct User { pub id: u64, pub name: String, pub email: String, \
         #[serde(skip)] pub password: PasswordHash, #[default] pub is_admin: bool, pub created_at: Timestamp }",
    );
    let shop = install_files("/admin", "Shop", Some(&shop), Lang::Vi);
    assert!(shop.make_user.unwrap().contains("is_admin: true,"));

    let with_role = user(
        "#[model] pub struct User { pub id: u64, pub name: String, pub email: String, \
         #[serde(skip)] pub password: PasswordHash, pub role: String }",
    );
    assert!(
        install_files("/admin", "Shop", Some(&with_role), Lang::Vi)
            .make_user
            .is_none()
    );
}

#[test]
fn the_panel_takes_the_path_and_the_app_name() {
    let files = install_files("/quan-tri", "Tiệm \"Lá\"", None, Lang::Vi);
    assert!(
        files
            .panel
            .contains("Panel::make(\"quan-tri\")\n        .path(\"/quan-tri\")")
    );
    assert!(files.panel.contains(".brand(\"Tiệm \\\"Lá\\\"\")"));
    assert!(files.test.contains("app.get(\"/quan-tri/_me\")"));
}

#[test]
fn a_list_of_emails_needs_verified_emails() {
    let unverified = user(
        r#"
        #[model]
        pub struct User {
            pub id: u64,
            pub email: String,
            pub is_active: Option<bool>,
        }
    "#,
    );
    let files = install_files("/admin", "Shop", Some(&unverified), Lang::Vi);
    assert!(!files.admin_policy.contains("ADMIN_EMAILS"), "{}", files.admin_policy);
    assert!(
        files
            .admin_policy
            .contains("pub fn view_panel(_user: &User) -> bool {\n        // TODO(tinoleaf)")
    );
    assert!(
        files
            .warnings
            .iter()
            .any(|warning| warning.contains("email_verified_at"))
    );
    // A guard field of another type is skipped, with a warning.
    assert!(!files.admin_policy.contains("user.is_active"));
    assert!(files.warnings.iter().any(|warning| warning.contains("User.is_active")));
}
