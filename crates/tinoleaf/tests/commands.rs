//! `tinoleaf:install` and `make:tinoleaf-resource` run in an app whose base path is a fresh folder
//! holding the Shop models. What they write must match `tests/generated/` (run with
//! `TINOLEAF_BLESS=1` to rewrite it after a deliberate change), and running them again changes nothing.

mod common;

use std::path::{Path, PathBuf};

use laravel::testing::prelude::*;
use tinoleaf::TinoleafServiceProvider;

const MODELS: [(&str, &str); 6] = [
    ("category", include_str!("../src/commands/fixtures/category.rs")),
    ("product", include_str!("../src/commands/fixtures/product.rs")),
    ("customer", include_str!("../src/commands/fixtures/customer.rs")),
    ("order", include_str!("../src/commands/fixtures/order.rs")),
    ("user", include_str!("../src/commands/fixtures/user.rs")),
    ("promotion", include_str!("../src/commands/fixtures/promotion.rs")),
];

/// The files the commands write, relative to the app.
const WRITTEN: [&str; 18] = [
    "src/admin/mod.rs",
    "src/admin/resources/mod.rs",
    "src/admin/resources/category.rs",
    "src/admin/resources/customer.rs",
    "src/admin/resources/order.rs",
    "src/admin/resources/product.rs",
    "src/admin/resources/promotion.rs",
    "src/admin/resources/user.rs",
    "src/console/make_tinoleaf_user.rs",
    "src/policies/admin.rs",
    "src/policies/category.rs",
    "src/policies/customer.rs",
    "src/policies/mod.rs",
    "src/policies/order.rs",
    "src/policies/product.rs",
    "src/policies/promotion.rs",
    "src/policies/user.rs",
    "tests/admin_panel.rs",
];

fn folder(name: &str) -> PathBuf {
    Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("{name}-{}", std::process::id()))
}

/// An app whose base path is a new folder with the Shop models (and the folder of the test database).
fn app_in(name: &str) -> Application {
    let base = shop(name);
    common::configure_with(TinoleafServiceProvider::new())
        .with_envs([("APP_BASE_PATH", base.to_str().unwrap()), ("APP_NAME", "Tiệm bánh Lá")])
        .create()
}

fn commands_app() -> Application {
    app_in("commands")
}

fn errors_app() -> Application {
    app_in("commands-errors")
}

fn shop(name: &str) -> PathBuf {
    let base = folder(name);
    let _ = std::fs::remove_dir_all(&base);
    std::fs::create_dir_all(base.join("src/models")).unwrap();
    std::fs::create_dir_all(base.join("tests/storage")).unwrap();
    for (file, source) in MODELS {
        std::fs::write(base.join(format!("src/models/{file}.rs")), source).unwrap();
    }
    base
}

fn snapshot(base: &Path) -> Vec<(String, String)> {
    WRITTEN
        .iter()
        .map(|file| {
            (
                file.to_string(),
                std::fs::read_to_string(base.join(file)).unwrap_or_default(),
            )
        })
        .collect()
}

#[laravel::test(app = commands_app)]
async fn install_and_generate_write_the_expected_files_once(app: Application) {
    let base = folder("commands");

    app.command("tinoleaf:install")
        .await
        .assert_successful()
        .assert_error_output_contains("Đã tạo src/admin/mod.rs")
        .assert_output_contains("pub mod admin;\npub mod policies;")
        .assert_output_contains(
            "providers.add(tinoleaf::TinoleafServiceProvider::<tinoleaf_react::React>::new().panel(crate::admin::panel));",
        )
        .assert_output_contains("mod make_tinoleaf_user;");
    for model in ["Category", "Product", "Customer", "Order", "Promotion"] {
        app.command(&format!("make:tinoleaf-resource {model} --generate"))
            .await
            .assert_successful()
            .assert_output_contains(&format!(".resource::<resources::{model}Resource>()"))
            .assert_error_output_contains(&format!("{model}Policy đang từ chối mọi việc"));
    }
    app.command("make:tinoleaf-resource User --generate")
        .await
        .assert_successful()
        .assert_output_contains("  password: #[serde(skip)]")
        .assert_output_contains("  is_admin: cấp quyền")
        .assert_output_contains("  api_token: thông tin đăng nhập hoặc bí mật")
        .assert_output_contains("  is_locked: cấp quyền")
        .assert_error_output_contains("Kiểm lại create: password, is_admin bắt buộc");

    let written = snapshot(&base);
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/generated");
    for (file, text) in &written {
        assert!(!text.is_empty(), "{file} was not written");
        if std::env::var_os("TINOLEAF_BLESS").is_some() {
            std::fs::create_dir_all(golden.join(file).parent().unwrap()).unwrap();
            std::fs::write(golden.join(file), text).unwrap();
        } else {
            let expected = std::fs::read_to_string(golden.join(file)).unwrap_or_default();
            assert_eq!(text, &expected, "{file} differs from tests/generated/{file}");
        }
    }

    // A second run writes nothing and prints what it would have written.
    app.command("tinoleaf:install")
        .await
        .assert_successful()
        .assert_error_output_contains("src/admin/mod.rs đã có, không ghi đè.")
        .assert_error_output_missing("Đã tạo");
    app.command("make:tinoleaf-resource Product --generate --lang=en")
        .await
        .assert_successful()
        .assert_error_output_contains("src/admin/resources/product.rs exists and was not overwritten.");
    assert_eq!(snapshot(&base), written);
    std::fs::remove_dir_all(&base).unwrap();
}

#[laravel::test(app = errors_app)]
async fn bad_names_and_missing_models_stop_the_command(app: Application) {
    let base = folder("commands-errors");
    app.command("make:tinoleaf-resource product")
        .await
        .assert_exit_code(1)
        .assert_error_output_contains("Tên model viết như tên struct");
    app.command("make:tinoleaf-resource Invoice --generate --lang=en")
        .await
        .assert_exit_code(1)
        .assert_error_output_contains("Cannot read src/models/invoice.rs");
    app.command("make:tinoleaf-resource Table")
        .await
        .assert_exit_code(1)
        .assert_error_output_contains("Table trùng một tên");
    app.command("tinoleaf:install --path=Admin")
        .await
        .assert_exit_code(1)
        .assert_error_output_contains("--path viết như /admin");
    // Without --generate the model file is not needed, and the resource is empty.
    app.command("make:tinoleaf-resource Invoice").await.assert_successful();
    // Compiled by `generated_code.rs` as a resource of `Customer`.
    app.command("make:tinoleaf-resource Customer").await.assert_successful();
    let plain = std::fs::read_to_string(base.join("src/admin/resources/customer.rs")).unwrap();
    let golden = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/generated/plain/customer.rs");
    if std::env::var_os("TINOLEAF_BLESS").is_some() {
        std::fs::create_dir_all(golden.parent().unwrap()).unwrap();
        std::fs::write(&golden, &plain).unwrap();
    } else {
        assert_eq!(plain, std::fs::read_to_string(&golden).unwrap_or_default());
    }
    assert!(plain.contains("pub struct CustomerCreateInput {}"), "{plain}");
    std::fs::remove_dir_all(&base).unwrap();
}

fn panel_flag_app() -> Application {
    app_in("commands-panel-flag")
}

#[laravel::test(app = panel_flag_app)]
async fn panel_flag_writes_into_target_panel_and_rejects_invalid_slugs(app: Application) {
    let base = folder("commands-panel-flag");
    for bad in ["Warehouse", "../evil", "/warehouse", "my_panel", "-warehouse", ""] {
        let arg = if bad.is_empty() {
            "make:tinoleaf-resource Product --panel=".to_owned()
        } else {
            format!("make:tinoleaf-resource Product --panel={bad}")
        };
        app.command(&arg)
            .await
            .assert_exit_code(1)
            .assert_error_output_contains("--panel phải là slug");
    }
    app.command("make:tinoleaf-resource Product --panel=BadSlug --lang=en")
        .await
        .assert_exit_code(1)
        .assert_error_output_contains("--panel must be a slug");
    assert!(!base.join("src/admin").exists());
    assert!(!base.join("src/policies").exists());

    app.command("make:tinoleaf-resource Product --generate --panel=warehouse")
        .await
        .assert_successful()
        .assert_error_output_contains("Đã tạo src/warehouse/resources/product.rs")
        .assert_error_output_contains("Thêm vào src/warehouse/resources/mod.rs:")
        .assert_error_output_contains("Đăng ký trong panel (src/warehouse/mod.rs):");
    assert!(base.join("src/warehouse/resources/product.rs").is_file());
    assert!(base.join("src/policies/product.rs").is_file());
    assert!(!base.join("src/admin/resources/product.rs").exists());

    // Hyphenated panel slugs map to valid Rust module folders (`back-office` -> `src/back_office/`).
    app.command("make:tinoleaf-resource Order --panel=back-office --lang=en")
        .await
        .assert_successful()
        .assert_error_output_contains("Created src/back_office/resources/order.rs")
        .assert_error_output_contains("Add to src/back_office/resources/mod.rs:")
        .assert_error_output_contains("Register it in the panel (src/back_office/mod.rs):");
    assert!(base.join("src/back_office/resources/order.rs").is_file());

    std::fs::remove_dir_all(&base).unwrap();
}
