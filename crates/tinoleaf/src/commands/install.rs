//! `tinoleaf:install [--path=/admin]`: an empty panel, its `AdminPolicy`, a `make:tinoleaf-user`
//! command and a test, written into the app. Lines for files the app already has are printed.

use laravel::console::{Console, command};

use super::model_parser::{FieldKind, ModelInfo, parse};
use super::{Lang, fill, write_new};

const PANEL: &str = include_str!("templates/admin_panel.rs.tpl");
const RESOURCES: &str = include_str!("templates/admin_resources.rs.tpl");
const ADMIN_POLICY: &str = include_str!("templates/admin_policy.rs.tpl");
const POLICIES: &str = include_str!("templates/policies.rs.tpl");
const MAKE_USER: &str = include_str!("templates/make_user.rs.tpl");
const TEST: &str = include_str!("templates/admin_test.rs.tpl");

/// Add an admin panel to this app.
#[command("tinoleaf:install")]
pub async fn install(
    /// Where the panel lives.
    #[arg(long, default_value = "/admin")]
    path: String,
    /// Language of the messages and of the comments in the generated code.
    #[arg(long, value_enum, default_value_t = Lang::Vi)]
    lang: Lang,
    console: &mut Console,
) -> laravel::Result<u8> {
    let valid = path.len() > 1
        && path.starts_with('/')
        && path[1..].split('/').all(|segment| {
            !segment.is_empty()
                && segment
                    .chars()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-' || c == '_')
        });
    if !valid {
        console.error(lang.pick(
            "--path viết như /admin: chữ thường, số, - và _.",
            "Write --path like /admin: lowercase letters, digits, - and _.",
        ));
        return Ok(1);
    }
    let config = laravel::config();
    let base = config.app.base_path.clone();
    let user = std::fs::read_to_string(base.join("src/models/user.rs"))
        .ok()
        .and_then(|source| parse(&source, Some("User")).ok());
    let files = install_files(&path, &config.app.name, user.as_ref(), lang);

    write_new(console, lang, &base, "src/admin/mod.rs", &files.panel)?;
    write_new(console, lang, &base, "src/admin/resources/mod.rs", &files.resources)?;
    write_new(console, lang, &base, "src/policies/admin.rs", &files.admin_policy)?;
    if !write_new(console, lang, &base, "src/policies/mod.rs", POLICIES)? {
        console.info(lang.pick("Thêm vào src/policies/mod.rs:", "Add to src/policies/mod.rs:"));
        console.line("mod admin;\npub use admin::AdminPolicy;");
    }
    match &files.make_user {
        Some(make_user) => {
            write_new(console, lang, &base, "src/console/make_tinoleaf_user.rs", make_user)?;
            console.info(lang.pick("Thêm vào src/console/mod.rs:", "Add to src/console/mod.rs:"));
            console.line("mod make_tinoleaf_user;");
        }
        None => console.warn(lang.pick(
            "User không giống User của starter (thiếu name, email, password hoặc có trường bắt buộc khác): \
             không sinh make:tinoleaf-user. Tạo người dùng quản trị bằng seeder hoặc lệnh của app.",
            "User differs from the starter's (no name, email or password, or other required fields): \
             make:tinoleaf-user was not written. Create an admin with a seeder or a command of the app.",
        )),
    }
    write_new(console, lang, &base, "tests/admin_panel.rs", &files.test)?;

    console.info(lang.pick("Thêm vào src/lib.rs:", "Add to src/lib.rs:"));
    console.line("pub mod admin;\npub mod policies;");
    console.info(lang.pick(
        "Trong src/app.rs, thay dòng đăng ký TinoleafServiceProvider đang có bằng dòng sau (thêm .panel):",
        "In src/app.rs, replace the line that registers TinoleafServiceProvider with this one (adds .panel):",
    ));
    console.line(
        "providers.add(tinoleaf::TinoleafServiceProvider::<tinoleaf_react::React>::new().panel(crate::admin::panel));",
    );
    for warning in &files.warnings {
        console.warn(warning);
    }
    Ok(0)
}

/// What `tinoleaf:install` writes.
#[derive(Debug)]
pub(crate) struct InstallFiles {
    pub(crate) panel: String,
    pub(crate) resources: String,
    pub(crate) admin_policy: String,
    /// `None` when the app's `User` is not the starter's.
    pub(crate) make_user: Option<String>,
    pub(crate) test: String,
    pub(crate) warnings: Vec<String>,
}

/// A rule of `login_guard`, for a field the `User` may have.
struct Guard {
    field: &'static str,
    /// `true`: a `bool`; `false`: an `Option<..>`.
    flag: bool,
    expression: &'static str,
    /// Who it refuses, in Vietnamese and in English.
    refuses: (&'static str, &'static str),
}

const LOCKED: (&str, &str) = ("bị khoá", "locked");
const BANNED: (&str, &str) = ("bị cấm hoặc tạm ngưng", "banned or suspended");
const INACTIVE: (&str, &str) = ("không hoạt động", "inactive");
const TWO_FACTOR: (&str, &str) = (
    "đã bật 2FA (Tinoleaf 0.1 chưa có bước 2FA)",
    "with 2FA (Tinoleaf 0.1 has no 2FA step)",
);
const UNVERIFIED: (&str, &str) = ("chưa xác minh email", "with an unverified email");

const GUARDS: [Guard; 14] = [
    Guard {
        field: "is_locked",
        flag: true,
        expression: "!user.is_locked",
        refuses: LOCKED,
    },
    Guard {
        field: "locked_at",
        flag: false,
        expression: "user.locked_at.is_none()",
        refuses: LOCKED,
    },
    Guard {
        field: "is_banned",
        flag: true,
        expression: "!user.is_banned",
        refuses: BANNED,
    },
    Guard {
        field: "banned_at",
        flag: false,
        expression: "user.banned_at.is_none()",
        refuses: BANNED,
    },
    Guard {
        field: "is_blocked",
        flag: true,
        expression: "!user.is_blocked",
        refuses: BANNED,
    },
    Guard {
        field: "blocked_at",
        flag: false,
        expression: "user.blocked_at.is_none()",
        refuses: BANNED,
    },
    Guard {
        field: "is_suspended",
        flag: true,
        expression: "!user.is_suspended",
        refuses: BANNED,
    },
    Guard {
        field: "suspended_at",
        flag: false,
        expression: "user.suspended_at.is_none()",
        refuses: BANNED,
    },
    Guard {
        field: "is_active",
        flag: true,
        expression: "user.is_active",
        refuses: INACTIVE,
    },
    Guard {
        field: "is_disabled",
        flag: true,
        expression: "!user.is_disabled",
        refuses: INACTIVE,
    },
    Guard {
        field: "disabled_at",
        flag: false,
        expression: "user.disabled_at.is_none()",
        refuses: INACTIVE,
    },
    Guard {
        field: "two_factor_secret",
        flag: false,
        expression: "user.two_factor_secret.is_none()",
        refuses: TWO_FACTOR,
    },
    Guard {
        field: "two_factor_confirmed_at",
        flag: false,
        expression: "user.two_factor_confirmed_at.is_none()",
        refuses: TWO_FACTOR,
    },
    Guard {
        field: "email_verified_at",
        flag: false,
        expression: "user.email_verified_at.is_some()",
        refuses: UNVERIFIED,
    },
];

pub(crate) fn install_files(path: &str, app_name: &str, user: Option<&ModelInfo>, lang: Lang) -> InstallFiles {
    let field = |name: &str| user.and_then(|user| user.fields.iter().find(|field| field.name == name));
    let is_admin = field("is_admin").is_some_and(|field| field.kind() == FieldKind::Bool && !field.optional);
    let email = field("email").is_some_and(|field| field.kind() == FieldKind::Text && !field.optional);
    // Without verification, whoever signs up first with a listed email would get in.
    let verified = field("email_verified_at").is_some_and(|field| field.optional);
    let mut warnings = Vec::new();

    let (admin_emails, view_user, view_body, view_doc) = if is_admin {
        (
            String::new(),
            "user",
            "        user.is_admin".to_owned(),
            lang.pick(
                "Người có `is_admin` vào được panel.",
                "Users with `is_admin` may use the panel.",
            ),
        )
    } else if email && verified {
        warnings.push(
            lang.pick(
                "User không có is_admin: chưa ai vào được panel. Thêm email vào ADMIN_EMAILS trong \
                 src/policies/admin.rs, hoặc sửa view_panel.",
                "User has no is_admin: nobody may use the panel yet. Add emails to ADMIN_EMAILS in \
                 src/policies/admin.rs, or edit view_panel.",
            )
            .to_owned(),
        );
        (
            format!(
                "\n/// {}\nconst ADMIN_EMAILS: &[&str] = &[];\n",
                lang.pick(
                    "TODO(tinoleaf): email được vào panel. Rỗng: không ai vào được.",
                    "TODO(tinoleaf): emails that may use the panel. Empty: nobody may.",
                )
            ),
            "user",
            "        ADMIN_EMAILS.contains(&user.email.as_str())".to_owned(),
            lang.pick(
                "Người có email trong `ADMIN_EMAILS` vào được panel.",
                "Users listed in `ADMIN_EMAILS` may use the panel.",
            ),
        )
    } else {
        warnings.push(
            if user.is_none() {
                lang.pick(
                    "Không đọc được User (src/models/user.rs): view_panel trả false; sửa trước khi dùng panel.",
                    "Could not read User (src/models/user.rs): view_panel returns false; edit it before using the \
                     panel.",
                )
            } else {
                lang.pick(
                    "User không có is_admin, cũng không có email_verified_at để tin danh sách email (ai đăng ký \
                     trước bằng email đó sẽ vào được): view_panel trả false. Thêm cột is_admin rồi sửa view_panel.",
                    "User has no is_admin, and no email_verified_at to trust a list of emails (whoever signs up \
                     first with one would get in): view_panel returns false. Add an is_admin column and edit \
                     view_panel.",
                )
            }
            .to_owned(),
        );
        (
            String::new(),
            "_user",
            format!(
                "        // {}\n        false",
                lang.pick(
                    "TODO(tinoleaf): ai được vào panel?",
                    "TODO(tinoleaf): who may use the panel?"
                )
            ),
            lang.pick("Chưa ai vào được panel.", "Nobody may use the panel yet."),
        )
    };

    let mut guards: Vec<&Guard> = Vec::new();
    for guard in &GUARDS {
        let Some(field) = field(guard.field) else { continue };
        let fits = match guard.flag {
            true => field.kind() == FieldKind::Bool && !field.optional,
            false => field.optional,
        };
        if fits {
            guards.push(guard);
        } else {
            warnings.push(match (lang, guard.flag) {
                (Lang::Vi, true) => format!(
                    "User.{} không phải bool: login_guard bỏ qua; tự thêm nếu cần.",
                    guard.field
                ),
                (Lang::Vi, false) => {
                    format!(
                        "User.{} không phải Option: login_guard bỏ qua; tự thêm nếu cần.",
                        guard.field
                    )
                }
                (Lang::En, true) => {
                    format!(
                        "User.{} is not a bool: login_guard skips it; add it by hand if needed.",
                        guard.field
                    )
                }
                (Lang::En, false) => format!(
                    "User.{} is not an Option: login_guard skips it; add it by hand if needed.",
                    guard.field
                ),
            });
        }
    }
    let (guard_user, guard_body, guard_doc) = if guards.is_empty() {
        warnings.push(
            lang.pick(
                "User không có trường khoá, cấm, 2FA hay xác minh email: login_guard cho mọi người qua. Kiểm lại \
                 src/policies/admin.rs.",
                "User has no locked, banned, 2FA or email verification field: login_guard lets everyone through. \
                 Check src/policies/admin.rs.",
            )
            .to_owned(),
        );
        (
            "_user",
            format!(
                "        // {}\n        true",
                lang.pick(
                    "TODO(tinoleaf): chặn tài khoản bị khoá hoặc chưa xác minh, nếu app có.",
                    "TODO(tinoleaf): refuse locked or unverified accounts, if the app has them.",
                )
            ),
            lang.pick("Mọi tài khoản đăng nhập được.", "Every account may sign in.")
                .to_owned(),
        )
    } else {
        let mut refused: Vec<&str> = Vec::new();
        for guard in &guards {
            let who = lang.pick(guard.refuses.0, guard.refuses.1);
            if !refused.contains(&who) {
                refused.push(who);
            }
        }
        let expressions: Vec<&str> = guards.iter().map(|guard| guard.expression).collect();
        (
            "user",
            format!("        {}", expressions.join("\n            && ")),
            match lang {
                Lang::Vi => format!(
                    "Từ chối tài khoản {}. Tinoleaf hỏi khi đăng nhập và ở mọi request.",
                    refused.join(", ")
                ),
                Lang::En => format!(
                    "Refuses accounts that are {}. Tinoleaf asks at sign-in and on every request.",
                    refused.join(", ")
                ),
            },
        )
    };

    let id = path[1..].replace('/', "-");
    let panel = fill(
        PANEL,
        &[
            (
                "header",
                lang.pick(
                    "Panel quản trị: Tinoleaf vẽ từ các khai báo này. Thêm resource bằng make:tinoleaf-resource.",
                    "The admin panel: Tinoleaf draws it from these declarations. Add resources with \
                     make:tinoleaf-resource.",
                ),
            ),
            ("id", &id),
            ("path", path),
            ("brand", &format!("{app_name:?}")),
        ],
    );
    let resources = fill(
        RESOURCES,
        &[("header", lang.pick("Resource của panel.", "Resources of the panel."))],
    );
    let admin_policy = fill(
        ADMIN_POLICY,
        &[
            (
                "header",
                lang.pick(
                    "Ai được vào panel quản trị. Không đọc biến môi trường: quyền nằm trong mã.",
                    "Who may use the admin panel. Nothing comes from environment variables: access lives in code.",
                ),
            ),
            ("admin_emails", &admin_emails),
            ("view_doc", view_doc),
            ("view_user", view_user),
            ("view_body", &view_body),
            ("guard_doc", &guard_doc),
            ("guard_user", guard_user),
            ("guard_body", &guard_body),
        ],
    );
    let make_user = starter_user(user).then(|| {
        let mut extra = String::new();
        if is_admin {
            extra.push_str("\n        is_admin: true,");
        }
        if field("email_verified_at").is_some_and(|field| field.optional) {
            extra.push_str("\n        email_verified_at: laravel::now(),");
        }
        let done = if is_admin {
            format!("{:?}", lang.pick("Đã tạo người dùng quản trị.", "Admin user created."))
        } else {
            match lang {
                Lang::Vi => {
                    "format!(\"Đã tạo người dùng. Thêm {email} vào ADMIN_EMAILS trong src/policies/admin.rs.\")"
                }
                Lang::En => "format!(\"User created. Add {email} to ADMIN_EMAILS in src/policies/admin.rs.\")",
            }
            .to_owned()
        };
        fill(
            MAKE_USER,
            &[
                (
                    "header",
                    lang.pick(
                        "`make:tinoleaf-user`: tạo người dùng vào được panel quản trị.",
                        "`make:tinoleaf-user`: creates a user who may use the admin panel.",
                    ),
                ),
                ("doc", lang.pick("Tạo người dùng quản trị.", "Create an admin user.")),
                ("ask_name", lang.pick("Tên", "Name")),
                ("ask_email", "Email"),
                ("ask_password", lang.pick("Mật khẩu", "Password")),
                (
                    "bad_email",
                    lang.pick("Nhập một địa chỉ email.", "Enter an email address."),
                ),
                (
                    "short_password",
                    lang.pick("Mật khẩu cần ít nhất 12 ký tự.", "Use at least 12 characters."),
                ),
                ("extra", &extra),
                ("done", &done),
            ],
        )
    });
    let test = fill(TEST, &[("path", path)]);
    InstallFiles {
        panel,
        resources,
        admin_policy,
        make_user,
        test,
        warnings,
    }
}

/// The starter's `User`: `name`, `email` and `password`, and every other field filled by the database,
/// by `make:tinoleaf-user` or left empty.
fn starter_user(user: Option<&ModelInfo>) -> bool {
    let Some(user) = user else { return false };
    let has = |name: &str, ty: &str| {
        user.fields
            .iter()
            .any(|field| field.name == name && field.ty == ty && !field.optional)
    };
    has("name", "String")
        && has("email", "String")
        && has("password", "PasswordHash")
        && user.fields.iter().all(|field| {
            field.optional
                || field.has_default
                || matches!(
                    field.name.as_str(),
                    "id" | "name" | "email" | "password" | "created_at" | "updated_at"
                )
                || (field.name == "is_admin" && field.kind() == FieldKind::Bool)
        })
}

#[cfg(test)]
mod tests;
