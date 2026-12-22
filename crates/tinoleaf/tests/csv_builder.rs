//! CSV export/import builders (`CsvExport`, `CsvImport`), static schema emission (`to_spec`),
//! and boot-time `Panel::check()` rules (policies, row/size limits, create-form membership,
//! and sensitive-field blocking).

mod common;

use common::{Category, CategoryResource, NameInput, NewProduct, Product, User, assert_schema, can_use_panel, user};
use laravel::db::Builder;
use laravel::testing::prelude::*;
use serde_json::Value;
use tinoleaf::PanelError;
use tinoleaf::prelude::*;
use tinoleaf::schema;

struct OtherUser;

fn allow_export(user: &User) -> bool {
    user.role == "admin"
}

fn allow_import(user: &User) -> bool {
    user.role == "admin"
}

struct CsvProductResource;

impl Resource for CsvProductResource {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "csv-products";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "sản phẩm"
    }
    fn plural_label() -> &'static str {
        "Sản phẩm"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        table
            .column(TextColumn::make(Product::name).label("Sản phẩm"))
            .column(TextColumn::make(Product::sku).label("SKU").mono())
            .column(
                TextColumn::make(Product::category_id)
                    .label("Danh mục")
                    .relationship(Category::name),
            )
            .column(MoneyColumn::make(Product::price).label("Giá"))
            .export_csv(
                CsvExport::make()
                    .filename("san-pham.csv")
                    .max_rows(10_000)
                    .can_export(allow_export),
            )
            .import_csv(
                CsvImport::<Product, User>::make()
                    .max_rows(1_000)
                    .max_kilobytes(2_048)
                    .can_import(allow_import)
                    .column("name", "Tên sản phẩm", true)
                    .column("sku", "SKU", true)
                    .column("category_id", "ID danh mục", true)
                    .column("price", "Giá bán (VND)", true)
                    .column("visible", "Hiển thị", false),
            )
    }
    fn form(form: Form<Product>) -> Form<Product> {
        form.field(TextInput::make(Product::name).label("Tên").required())
            .field(TextInput::make(Product::sku).label("SKU").required())
            .field(
                Select::make(Product::category_id)
                    .label("Danh mục")
                    .relationship(Category::name)
                    .required(),
            )
            .field(MoneyInput::make(Product::price).label("Giá").required())
            .field(Toggle::make(Product::visible).label("Hiển thị"))
    }
    fn query(_user: &User) -> Builder<Product> {
        Product::query()
    }
    fn can_view_any(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_view(user: &User, _record: &Product) -> bool {
        user.role == "admin"
    }
    fn can_create(user: &User) -> bool {
        user.role == "admin"
    }
    fn can_update(user: &User, _record: &Product) -> bool {
        user.role == "admin"
    }
    fn can_delete(user: &User, _record: &Product) -> bool {
        user.role == "admin"
    }
    async fn create(_input: NewProduct) -> laravel::Result<Product> {
        Err(laravel::abort_with(501, "unused"))
    }
    async fn update(record: Product, _input: NameInput) -> laravel::Result<Product> {
        Ok(record)
    }
    async fn delete(_record: Product) -> laravel::Result<()> {
        Ok(())
    }
}

macro_rules! csv_resource {
    ($name:ident, $slug:literal, |$table:ident| $table_body:expr, |$form:ident| $form_body:expr) => {
        struct $name;

        impl Resource for $name {
            type Model = Product;
            type User = User;
            type CreateInput = NewProduct;
            type UpdateInput = NameInput;
            const SLUG: &'static str = $slug;
            const ICON: Icon = Icon::Cube;

            fn label() -> &'static str {
                "sản phẩm"
            }
            fn plural_label() -> &'static str {
                "Sản phẩm"
            }
            fn table($table: Table<Product>) -> Table<Product> {
                $table_body
            }
            fn form($form: Form<Product>) -> Form<Product> {
                $form_body
            }
            fn query(_user: &User) -> Builder<Product> {
                Product::query()
            }
            fn can_view_any(_user: &User) -> bool {
                true
            }
            fn can_view(_user: &User, _record: &Product) -> bool {
                true
            }
            fn can_create(_user: &User) -> bool {
                true
            }
            fn can_update(_user: &User, _record: &Product) -> bool {
                true
            }
            fn can_delete(_user: &User, _record: &Product) -> bool {
                true
            }
            async fn create(_input: NewProduct) -> laravel::Result<Product> {
                Err(laravel::abort_with(501, "unused"))
            }
            async fn update(record: Product, _input: NameInput) -> laravel::Result<Product> {
                Ok(record)
            }
            async fn delete(_record: Product) -> laravel::Result<()> {
                Ok(())
            }
        }
    };
}

fn default_form(form: Form<Product>) -> Form<Product> {
    form.field(TextInput::make(Product::name).label("Tên").required())
        .field(TextInput::make(Product::sku).label("SKU").required())
        .field(NumberInput::make(Product::owner_id).label("Chủ sở hữu"))
}

csv_resource!(
    ExportMissingPolicy,
    "missing-export-policy",
    |table| table
        .column(TextColumn::make(Product::name).label("Tên"))
        .export_csv(CsvExport::<User>::make().filename("a.csv")),
    |form| default_form(form)
);

csv_resource!(
    ImportMissingPolicy,
    "missing-import-policy",
    |table| table
        .column(TextColumn::make(Product::name).label("Tên"))
        .import_csv(CsvImport::<Product, User>::make().column("name", "Tên", true)),
    |form| default_form(form)
);

csv_resource!(
    ExportRowsZero,
    "export-rows-zero",
    |table| table
        .column(TextColumn::make(Product::name).label("Tên"))
        .export_csv(CsvExport::make().max_rows(0).can_export(allow_export)),
    |form| default_form(form)
);

csv_resource!(
    ExportRowsTooHigh,
    "export-rows-too-high",
    |table| table
        .column(TextColumn::make(Product::name).label("Tên"))
        .export_csv(CsvExport::make().max_rows(50_001).can_export(allow_export)),
    |form| default_form(form)
);

csv_resource!(
    ExportBadFilename,
    "export-bad-filename",
    |table| table
        .column(TextColumn::make(Product::name).label("Tên"))
        .export_csv(CsvExport::make().filename("../secret.csv").can_export(allow_export)),
    |form| default_form(form)
);

csv_resource!(
    ExportNoColumns,
    "export-no-columns",
    |table| table.export_csv(CsvExport::make().can_export(allow_export)),
    |form| default_form(form)
);

csv_resource!(
    ExportWrongUser,
    "export-wrong-user",
    |table| table
        .column(TextColumn::make(Product::name).label("Tên"))
        .export_csv(CsvExport::make().can_export(|_: &OtherUser| true)),
    |form| default_form(form)
);

csv_resource!(
    ImportRowsTooHigh,
    "import-rows-too-high",
    |table| table.column(TextColumn::make(Product::name).label("Tên")).import_csv(
        CsvImport::<Product, User>::make()
            .max_rows(50_001)
            .can_import(allow_import)
            .column("name", "Tên", true)
    ),
    |form| default_form(form)
);

csv_resource!(
    ImportKbTooHigh,
    "import-kb-too-high",
    |table| table.column(TextColumn::make(Product::name).label("Tên")).import_csv(
        CsvImport::<Product, User>::make()
            .max_kilobytes(10_241)
            .can_import(allow_import)
            .column("name", "Tên", true)
    ),
    |form| default_form(form)
);

csv_resource!(
    ImportKbZero,
    "import-kb-zero",
    |table| table.column(TextColumn::make(Product::name).label("Tên")).import_csv(
        CsvImport::<Product, User>::make()
            .max_kilobytes(0)
            .can_import(allow_import)
            .column("name", "Tên", true)
    ),
    |form| default_form(form)
);

csv_resource!(
    ImportNoColumns,
    "import-no-columns",
    |table| table
        .column(TextColumn::make(Product::name).label("Tên"))
        .import_csv(CsvImport::<Product, User>::make().can_import(allow_import)),
    |form| default_form(form)
);

csv_resource!(
    ImportUnknownField,
    "import-unknown-field",
    |table| table.column(TextColumn::make(Product::name).label("Tên")).import_csv(
        CsvImport::<Product, User>::make()
            .can_import(allow_import)
            .column("price", "Giá", true)
    ),
    |form| default_form(form)
);

csv_resource!(
    ImportSensitiveField,
    "import-sensitive-field",
    |table| table.column(TextColumn::make(Product::name).label("Tên")).import_csv(
        CsvImport::<Product, User>::make()
            .can_import(allow_import)
            .column("owner_id", "Chủ sở hữu", true)
    ),
    |form| default_form(form)
);

csv_resource!(
    ImportDuplicateColumn,
    "import-dup-column",
    |table| table.column(TextColumn::make(Product::name).label("Tên")).import_csv(
        CsvImport::<Product, User>::make()
            .can_import(allow_import)
            .column("name", "Tên", true)
            .column("name", "Tên khác", false)
    ),
    |form| default_form(form)
);

csv_resource!(
    ImportEmptyLabel,
    "import-empty-label",
    |table| table.column(TextColumn::make(Product::name).label("Tên")).import_csv(
        CsvImport::<Product, User>::make()
            .can_import(allow_import)
            .column("name", "   ", true)
    ),
    |form| default_form(form)
);

csv_resource!(
    ImportWrongUser,
    "import-wrong-user",
    |table| table.column(TextColumn::make(Product::name).label("Tên")).import_csv(
        CsvImport::<Product, OtherUser>::make()
            .can_import(|_: &OtherUser| true)
            .column("name", "Tên", true)
    ),
    |form| default_form(form)
);

struct UserCsvSensitiveResource;

impl Resource for UserCsvSensitiveResource {
    type Model = User;
    type User = User;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "users-csv";
    const ICON: Icon = Icon::Users;

    fn label() -> &'static str {
        "người dùng"
    }
    fn plural_label() -> &'static str {
        "Người dùng"
    }
    fn table(table: Table<User>) -> Table<User> {
        table.column(TextColumn::make(User::name).label("Tên")).import_csv(
            CsvImport::<User, User>::make()
                .can_import(allow_import)
                .column("role", "Vai trò", true),
        )
    }
    fn form(form: Form<User>) -> Form<User> {
        form.field(TextInput::make(User::name).label("Tên").required())
            .field(TextInput::make(User::role).label("Vai trò").required())
    }
    fn query(_user: &User) -> Builder<User> {
        User::query()
    }
    fn can_view_any(_user: &User) -> bool {
        true
    }
    fn can_view(_user: &User, _record: &User) -> bool {
        true
    }
    fn can_create(_user: &User) -> bool {
        true
    }
    fn can_update(_user: &User, _record: &User) -> bool {
        true
    }
    fn can_delete(_user: &User, _record: &User) -> bool {
        true
    }
    async fn create(_input: NameInput) -> laravel::Result<User> {
        Err(laravel::abort_with(501, "unused"))
    }
    async fn update(record: User, _input: NameInput) -> laravel::Result<User> {
        Ok(record)
    }
    async fn delete(_record: User) -> laravel::Result<()> {
        Ok(())
    }
}

fn check_err<R: Resource<User = User>>() -> PanelError {
    Panel::make("admin")
        .path("/admin")
        .access(can_use_panel)
        .resource::<R>()
        .check()
        .expect_err("expected Panel::check to fail")
}

#[test]
fn csv_builders_produce_valid_schema_specs() {
    let export_spec = CsvExport::make()
        .filename("don-hang.csv")
        .max_rows(10_000)
        .can_export(allow_export)
        .to_spec();
    assert_eq!(
        export_spec,
        schema::CsvExportSpec {
            filename: Some("don-hang.csv".into()),
            max_rows: 10_000,
            can_export_unmasked: false,
        }
    );
    assert_schema("CsvExportSpec", &serde_json::to_value(&export_spec).unwrap());

    let import_spec = CsvImport::<Product, User>::make()
        .max_rows(1_000)
        .max_kilobytes(2_048)
        .can_import(allow_import)
        .column("name", "Tên sản phẩm", true)
        .column("stock", "Tồn kho", false)
        .to_spec();
    assert_eq!(import_spec.max_rows, 1_000);
    assert_eq!(import_spec.max_kb, 2_048);
    assert_eq!(import_spec.columns.len(), 2);
    assert!(import_spec.columns[0].required);
    assert!(!import_spec.columns[1].required);
    assert_schema("CsvImportSpec", &serde_json::to_value(&import_spec).unwrap());
}

#[test]
fn panel_check_accepts_valid_csv_export_and_import() {
    Panel::make("admin")
        .path("/admin")
        .access(can_use_panel)
        .resource::<CategoryResource>()
        .resource::<CsvProductResource>()
        .check()
        .expect("valid CSV export and import pass Panel::check");
}

#[test]
fn panel_check_rejects_invalid_csv_configurations_with_guidance() {
    let cases: [(&str, PanelError, &[&str]); 16] = [
        (
            "missing can_export",
            check_err::<ExportMissingPolicy>(),
            &["can_export"],
        ),
        (
            "missing can_import",
            check_err::<ImportMissingPolicy>(),
            &["can_import"],
        ),
        (
            "export max_rows 0",
            check_err::<ExportRowsZero>(),
            &["max_rows(0)", "50000"],
        ),
        (
            "export max_rows > 50000",
            check_err::<ExportRowsTooHigh>(),
            &["max_rows(50001)", "50000"],
        ),
        (
            "export bad filename",
            check_err::<ExportBadFilename>(),
            &["filename", "../secret.csv"],
        ),
        (
            "export without columns",
            check_err::<ExportNoColumns>(),
            &["at least one declared column"],
        ),
        ("export wrong user type", check_err::<ExportWrongUser>(), &["user type"]),
        (
            "import max_rows > 50000",
            check_err::<ImportRowsTooHigh>(),
            &["max_rows(50001)", "50000"],
        ),
        (
            "import max_kb > 10240",
            check_err::<ImportKbTooHigh>(),
            &["max_kilobytes(10241)", "10240"],
        ),
        (
            "import max_kb 0",
            check_err::<ImportKbZero>(),
            &["max_kilobytes(0)", "10240"],
        ),
        ("import no columns", check_err::<ImportNoColumns>(), &["no columns"]),
        (
            "import unknown form field",
            check_err::<ImportUnknownField>(),
            &["price", "Resource::form"],
        ),
        (
            "import sensitive product field",
            check_err::<ImportSensitiveField>(),
            &["owner_id", "sensitive"],
        ),
        (
            "import duplicate column",
            check_err::<ImportDuplicateColumn>(),
            &["duplicate", "name"],
        ),
        (
            "import empty label",
            check_err::<ImportEmptyLabel>(),
            &["label cannot be empty"],
        ),
        ("import wrong user type", check_err::<ImportWrongUser>(), &["user type"]),
    ];

    for (label, err, expected_parts) in cases {
        let message = err.to_string();
        for part in expected_parts {
            assert!(
                message.contains(part),
                "case `{label}`: expected `{part}` in `{message}`"
            );
        }
    }

    let user_err = check_err::<UserCsvSensitiveResource>().to_string();
    assert!(
        user_err.contains("role") && user_err.contains("sensitive"),
        "expected sensitive block on user role, got `{user_err}`"
    );
}

fn app_with_csv() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .path("/admin")
            .brand("Tiệm bánh")
            .access(can_use_panel)
            .resource::<CategoryResource>()
            .resource::<CsvProductResource>()
    });
    common::configure_with(provider).create()
}

#[laravel::test(app = app_with_csv)]
async fn schema_page_emits_csv_to_a_user_its_policies_allow(app: Application) {
    let admin = user("admin").await;
    let body: Value = app
        .get("/admin/_schema?page=csv-products")
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Page", &body);
    assert!(body["table"].get("csv_export").is_some());
    assert!(body["table"].get("csv_import").is_some());
}
