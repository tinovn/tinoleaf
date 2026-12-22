//! Phase 12 Vietnam localization & PII protection tests:
//! - Shared cross-language vector suite (`schema/v1/fixtures/vn-validation-vectors.json`);
//! - `Panel::check` boot-time PII leak blocks (`mask_vn_id`, `mask_vn_phone`, `mask`, `vn_phone_e164`);
//! - Server-side masking across all 6 read/export paths (`_rows`, `_export`, `_export?ids[]=`,
//!   `_search`, `_pages/{page}/_tables/{block}`, `_widgets/{id}`, `_relations/.../_rows`);
//! - `?unmasked=1` authorization (`403` before `422` and `429`, CSV formula defusing preserved);
//! - Server-side normalization & localized `422` errors (never echoing raw input) on `_records` and `_cell`.

mod common;

use common::{Category, EditProduct, NewProduct, Product, User, assert_schema, category, product, user};
use laravel::db::Builder;
use laravel::model::{Column, create, update};
use laravel::testing::prelude::*;
use serde::Deserialize;
use serde_json::{Value, json};
use tinoleaf::prelude::*;
use tinoleaf::vn_rules::{
    mask_text, mask_vn_id, mask_vn_phone, validate_vn_id_card, validate_vn_phone, validate_vn_tax_code,
};

#[derive(Deserialize)]
struct VectorSuite {
    tax_code: Vec<TaxVector>,
    id_card: Vec<IdCardVector>,
    phone: Vec<PhoneVector>,
    mask_vn_id: Vec<SimpleMaskVector>,
    mask_vn_phone: Vec<SimpleMaskVector>,
    mask: Vec<CustomMaskVector>,
}

#[derive(Deserialize)]
struct TaxVector {
    name: String,
    raw: String,
    allow_personal_id: bool,
    valid: bool,
    normalized: Option<String>,
}

#[derive(Deserialize)]
struct IdCardVector {
    name: String,
    raw: String,
    valid: bool,
    normalized: Option<String>,
}

#[derive(Deserialize)]
struct PhoneVector {
    name: String,
    raw: String,
    allow_landline: bool,
    e164: bool,
    valid: bool,
    normalized: Option<String>,
}

#[derive(Deserialize)]
struct SimpleMaskVector {
    name: String,
    raw: String,
    masked: String,
}

#[derive(Deserialize)]
struct CustomMaskVector {
    name: String,
    raw: String,
    keep_start: usize,
    keep_end: usize,
    masked: String,
}

#[test]
fn vn_validation_vectors_match_shared_fixture() {
    let raw = std::fs::read_to_string(format!(
        "{}/../../schema/v1/fixtures/vn-validation-vectors.json",
        env!("CARGO_MANIFEST_DIR")
    ))
    .expect("read vn-validation-vectors.json");
    let suite: VectorSuite = serde_json::from_str(&raw).expect("parse vn-validation-vectors.json");
    let total = suite.tax_code.len()
        + suite.id_card.len()
        + suite.phone.len()
        + suite.mask_vn_id.len()
        + suite.mask_vn_phone.len()
        + suite.mask.len();
    assert!(total >= 50, "expected at least 50 vectors, got {total}");

    for v in &suite.tax_code {
        let got = validate_vn_tax_code(&v.raw, v.allow_personal_id);
        if v.valid {
            assert_eq!(
                got.as_deref(),
                Ok(v.normalized.as_deref().unwrap()),
                "tax_code vector `{}` failed",
                v.name
            );
        } else {
            assert!(got.is_err(), "tax_code vector `{}` should fail: {:?}", v.name, got);
        }
    }

    for v in &suite.id_card {
        let got = validate_vn_id_card(&v.raw);
        if v.valid {
            assert_eq!(
                got.as_deref(),
                Ok(v.normalized.as_deref().unwrap()),
                "id_card vector `{}` failed",
                v.name
            );
        } else {
            assert!(got.is_err(), "id_card vector `{}` should fail: {:?}", v.name, got);
        }
    }

    for v in &suite.phone {
        let got = validate_vn_phone(&v.raw, v.allow_landline, v.e164);
        if v.valid {
            assert_eq!(
                got.as_deref(),
                Ok(v.normalized.as_deref().unwrap()),
                "phone vector `{}` failed",
                v.name
            );
        } else {
            assert!(got.is_err(), "phone vector `{}` should fail: {:?}", v.name, got);
        }
    }

    for v in &suite.mask_vn_id {
        assert_eq!(mask_vn_id(&v.raw), v.masked, "mask_vn_id vector `{}`", v.name);
    }

    for v in &suite.mask_vn_phone {
        assert_eq!(mask_vn_phone(&v.raw), v.masked, "mask_vn_phone vector `{}`", v.name);
    }

    for v in &suite.mask {
        assert_eq!(
            mask_text(&v.raw, v.keep_start, v.keep_end),
            v.masked,
            "mask vector `{}`",
            v.name
        );
    }
}

macro_rules! check_resource {
    (
        $name:ident,
        table: |$t:ident| $table_expr:expr,
        form: |$f:ident| $form_expr:expr
        $(, global_search: $gs:expr )?
    ) => {
        struct $name;
        impl Resource for $name {
            type Model = Product;
            type User = User;
            type CreateInput = NewProduct;
            type UpdateInput = EditProduct;
            const SLUG: &'static str = "items";
            const ICON: Icon = Icon::Cube;
            fn label() -> &'static str {
                "mục"
            }
            fn plural_label() -> &'static str {
                "Mục"
            }
            fn table($t: Table<Product>) -> Table<Product> {
                $table_expr
            }
            fn form($f: Form<Product>) -> Form<Product> {
                $form_expr
            }
            $(
                fn globally_searchable_columns() -> &'static [Column<Product, String>] {
                    $gs
                }
            )?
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
            async fn create(input: NewProduct) -> laravel::Result<Product> {
                create!(Product { ..input }).await
            }
            async fn update(mut record: Product, input: EditProduct) -> laravel::Result<Product> {
                update!(record { ..input }).await?;
                Ok(record)
            }
            async fn delete(_record: Product) -> laravel::Result<()> {
                Ok(())
            }
        }
    };
}

fn check_panel<R: Resource<User = User>>() -> Result<(), tinoleaf::PanelError> {
    Panel::make("admin")
        .path("/admin")
        .access(|_: &User| true)
        .resource::<R>()
        .check()
}

#[test]
fn panel_check_enforces_mask_and_vn_format_rules() {
    // 1. vn_phone_e164 without vn_phone / vn_phone_with_landline fails.
    check_resource!(
        BadE164,
        table: |t| t.column(TextColumn::make(Product::sku)),
        form: |f| f.field(TextInput::make(Product::sku).vn_phone_e164())
    );
    let err = check_panel::<BadE164>().unwrap_err().to_string();
    assert!(err.contains("vn_phone_e164"), "unexpected error: {err}");

    // 2. mask_vn_id blocks searchable, sortable, editable, copyable, default_sort, filter, advanced_filter_field.
    check_resource!(
        BadIdSearchable,
        table: |t| t.column(TextColumn::make(Product::sku).mask_vn_id().searchable()),
        form: |f| f.field(TextInput::make(Product::sku).vn_id_card())
    );
    assert!(
        check_panel::<BadIdSearchable>()
            .unwrap_err()
            .to_string()
            .contains("searchable")
    );

    check_resource!(
        BadIdSortable,
        table: |t| t.column(TextColumn::make(Product::sku).mask_vn_id().sortable()),
        form: |f| f.field(TextInput::make(Product::sku).vn_id_card())
    );
    assert!(
        check_panel::<BadIdSortable>()
            .unwrap_err()
            .to_string()
            .contains("sortable")
    );

    check_resource!(
        BadIdEditable,
        table: |t| t.column(TextColumn::make(Product::sku).mask_vn_id().editable()),
        form: |f| f.field(TextInput::make(Product::sku).vn_id_card())
    );
    assert!(
        check_panel::<BadIdEditable>()
            .unwrap_err()
            .to_string()
            .contains("editable")
    );

    check_resource!(
        BadIdCopyable,
        table: |t| t.column(TextColumn::make(Product::sku).mask_vn_id().copyable()),
        form: |f| f.field(TextInput::make(Product::sku).vn_id_card())
    );
    assert!(
        check_panel::<BadIdCopyable>()
            .unwrap_err()
            .to_string()
            .contains("copyable")
    );

    check_resource!(
        BadIdDefaultSort,
        table: |t| t
            .column(TextColumn::make(Product::sku).mask_vn_id())
            .default_sort(Product::sku, SortDirection::Asc),
        form: |f| f.field(TextInput::make(Product::sku).vn_id_card())
    );
    assert!(
        check_panel::<BadIdDefaultSort>()
            .unwrap_err()
            .to_string()
            .contains("default_sort")
    );

    check_resource!(
        BadIdFilter,
        table: |t| t
            .column(TextColumn::make(Product::sku).mask_vn_id())
            .filter(SelectFilter::make(Product::sku).options([("079201001234", "A")])),
        form: |f| f.field(TextInput::make(Product::sku).vn_id_card())
    );
    assert!(check_panel::<BadIdFilter>().unwrap_err().to_string().contains("filter"));

    check_resource!(
        BadIdAdvFilter,
        table: |t| t
            .column(TextColumn::make(Product::sku).mask_vn_id())
            .advanced_filter_field(FilterField::text(Product::sku)),
        form: |f| f.field(TextInput::make(Product::sku).vn_id_card())
    );
    assert!(
        check_panel::<BadIdAdvFilter>()
            .unwrap_err()
            .to_string()
            .contains("advanced filter")
    );

    // Auto-derived advanced_filters skips mask_vn_id automatically and passes check.
    check_resource!(
        OkAutoAdvFilter,
        table: |t| t
            .column(TextColumn::make(Product::name).searchable())
            .column(TextColumn::make(Product::sku).mask_vn_id())
            .advanced_filters(),
        form: |f| f
            .field(TextInput::make(Product::name))
            .field(TextInput::make(Product::sku).vn_id_card())
    );
    check_panel::<OkAutoAdvFilter>().expect("auto advanced_filters should skip mask_vn_id");
    let built_adv = OkAutoAdvFilter::table(Table::new()).schema().advanced_filters;
    assert_eq!(built_adv.len(), 1);
    assert_eq!(built_adv[0].name, "name");

    // 3. globally_searchable_columns blocks mask_vn_id and vn_id_card.
    check_resource!(
        BadGlobalSearchId,
        table: |t| t.column(TextColumn::make(Product::sku)),
        form: |f| f.field(TextInput::make(Product::sku).vn_id_card()),
        global_search: &[Product::sku]
    );
    assert!(
        check_panel::<BadGlobalSearchId>()
            .unwrap_err()
            .to_string()
            .contains("globally_searchable_columns")
    );

    // 4. mask_vn_phone and mask(2, 2): block editable & copyable, allow searchable.
    check_resource!(
        BadPhoneEditable,
        table: |t| t.column(TextColumn::make(Product::sku).mask_vn_phone().editable()),
        form: |f| f.field(TextInput::make(Product::sku).vn_phone())
    );
    assert!(
        check_panel::<BadPhoneEditable>()
            .unwrap_err()
            .to_string()
            .contains("editable")
    );

    check_resource!(
        BadCustomCopyable,
        table: |t| t.column(TextColumn::make(Product::sku).mask(2, 2).copyable()),
        form: |f| f.field(TextInput::make(Product::sku))
    );
    assert!(
        check_panel::<BadCustomCopyable>()
            .unwrap_err()
            .to_string()
            .contains("copyable")
    );

    check_resource!(
        OkPhoneSearchable,
        table: |t| t.column(TextColumn::make(Product::sku).mask_vn_phone().searchable()),
        form: |f| f.field(TextInput::make(Product::sku).vn_phone().vn_phone_e164())
    );
    check_panel::<OkPhoneSearchable>().expect("mask_vn_phone allows searchable");

    // 5. TableWidget and CustomPage PageTable also block mask_vn_id().searchable().
    let bad_widget = Panel::make("admin")
        .path("/admin")
        .access(|_: &User| true)
        .resource::<OkPhoneSearchable>()
        .widget(
            TableWidget::<OkPhoneSearchable>::latest("latest-items", 5)
                .column(TextColumn::make(Product::sku).mask_vn_id().searchable()),
        )
        .check();
    assert!(bad_widget.unwrap_err().to_string().contains("searchable"));

    let bad_page_table = Panel::make("admin")
        .path("/admin")
        .access(|_: &User| true)
        .resource::<OkPhoneSearchable>()
        .custom_page(
            CustomPage::make("audit", "Audit").can_access(|_: &User| true).table(
                PageTable::<OkPhoneSearchable>::make("tbl", "Bảng")
                    .table(|t| t.column(TextColumn::make(Product::sku).mask_vn_id().searchable())),
            ),
        )
        .check();
    assert!(bad_page_table.unwrap_err().to_string().contains("searchable"));
}

// --- Full HTTP runtime test suite across all read/export/write paths ---

struct VnCategoryResource;

impl Resource for VnCategoryResource {
    type Model = Category;
    type User = User;
    type CreateInput = common::NameInput;
    type UpdateInput = common::NameInput;
    const SLUG: &'static str = "categories";
    const ICON: Icon = Icon::Tag;

    fn label() -> &'static str {
        "nhóm"
    }
    fn plural_label() -> &'static str {
        "Nhóm"
    }
    fn table(table: Table<Category>) -> Table<Category> {
        table
            .column(TextColumn::make(Category::name).label("Nhóm"))
            .action(ViewAction)
    }
    fn form(form: Form<Category>) -> Form<Category> {
        form.field(TextInput::make(Category::name).label("Nhóm").required())
    }
    fn infolist(infolist: Infolist<Category>) -> Infolist<Category> {
        infolist.entry(TextEntry::make(Category::name).label("Nhóm"))
    }
    fn relations() -> Vec<RelationManager<Category, User>> {
        vec![
            RelationManager::has_many::<VnCustomerResource>("customers", Product::category_id)
                .title("Khách trong nhóm")
                .table(|t| {
                    t.column(TextColumn::make(Product::name).label("Mã số thuế")).column(
                        TextColumn::make(Product::sku)
                            .label("Điện thoại")
                            .mono()
                            .mask_vn_phone(),
                    )
                })
                .into(),
        ]
    }
    fn query(_user: &User) -> Builder<Category> {
        Category::query()
    }
    fn can_view_any(_user: &User) -> bool {
        true
    }
    fn can_view(_user: &User, _record: &Category) -> bool {
        true
    }
    fn can_create(_user: &User) -> bool {
        true
    }
    fn can_update(_user: &User, _record: &Category) -> bool {
        true
    }
    fn can_delete(_user: &User, _record: &Category) -> bool {
        false
    }
    async fn create(_input: common::NameInput) -> laravel::Result<Category> {
        Err(laravel::abort_with(501, "unused"))
    }
    async fn update(record: Category, _input: common::NameInput) -> laravel::Result<Category> {
        Ok(record)
    }
    async fn delete(_record: Category) -> laravel::Result<()> {
        Ok(())
    }
}

struct VnCustomerResource;

impl Resource for VnCustomerResource {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "customers";
    const ICON: Icon = Icon::Users;

    fn label() -> &'static str {
        "khách hàng"
    }
    fn plural_label() -> &'static str {
        "Khách hàng"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        table
            .column(
                TextColumn::make(Product::name)
                    .label("Mã số thuế")
                    .description(Product::sku)
                    .searchable()
                    .editable(),
            )
            .column(
                TextColumn::make(Product::sku)
                    .label("Điện thoại")
                    .mono()
                    .mask_vn_phone()
                    .searchable(),
            )
            .column(MoneyColumn::make(Product::price).label("Hạn mức").in_words())
            .column(DateColumn::make(Product::created_at).label("Ngày tạo").lunar())
            .action(EditAction)
            .export_csv(
                CsvExport::make()
                    .filename("khach-hang.csv")
                    .can_export(|u: &User| u.role != "viewer")
                    .can_export_unmasked(|u: &User| u.role == "admin"),
            )
    }
    fn form(form: Form<Product>) -> Form<Product> {
        form.field(
            TextInput::make(Product::name)
                .label("Mã số thuế")
                .vn_tax_code()
                .required(),
        )
        .field(TextInput::make(Product::sku).label("Điện thoại").vn_phone().required())
        .field(
            Select::make(Product::category_id)
                .relationship(Category::name)
                .label("Nhóm")
                .required(),
        )
        .field(MoneyInput::make(Product::price).label("Hạn mức").in_words().required())
        .field(Toggle::make(Product::visible).label("Hiện"))
    }
    fn globally_searchable_columns() -> &'static [Column<Product, String>] {
        &[Product::name, Product::sku]
    }
    fn global_search_subtitle(record: &Product) -> Option<String> {
        Some(format!("ĐT: {}", record.sku))
    }
    fn query(_user: &User) -> Builder<Product> {
        Product::query()
    }
    fn can_view_any(user: &User) -> bool {
        common::can_use_panel(user)
    }
    fn can_view(user: &User, _record: &Product) -> bool {
        common::can_use_panel(user)
    }
    fn can_create(user: &User) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_update(user: &User, _record: &Product) -> bool {
        matches!(user.role.as_str(), "admin" | "staff")
    }
    fn can_delete(user: &User, _record: &Product) -> bool {
        user.role == "admin"
    }
    async fn create(input: NewProduct) -> laravel::Result<Product> {
        create!(Product { ..input }).await
    }
    async fn update(mut record: Product, input: EditProduct) -> laravel::Result<Product> {
        update!(record { ..input }).await?;
        Ok(record)
    }
    async fn delete(record: Product) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }
}

fn vn_app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .path("/admin")
            .access(common::can_use_panel)
            .resource::<VnCustomerResource>()
            .resource::<VnCategoryResource>()
            .widget(
                TableWidget::<VnCustomerResource>::latest("khach-moi", 5)
                    .title("Khách mới")
                    .column(TextColumn::make(Product::name).label("Mã số thuế"))
                    .column(TextColumn::make(Product::sku).label("Điện thoại").mask_vn_phone()),
            )
            .custom_page(
                CustomPage::make("bao-cao", "Báo cáo")
                    .can_access(common::can_use_panel)
                    .table(
                        PageTable::<VnCustomerResource>::make("ds-khach", "Danh sách khách").table(|t| {
                            t.column(TextColumn::make(Product::name).label("Mã số thuế"))
                                .column(TextColumn::make(Product::sku).label("Điện thoại").mask_vn_phone())
                        }),
                    ),
            )
    });
    common::configure_with(provider).create()
}

fn csv_text(raw: String) -> String {
    raw.strip_prefix('\u{feff}').expect("missing UTF-8 BOM").to_owned()
}

#[laravel::test(app = vn_app)]
async fn masking_covers_all_read_and_export_paths_and_normalizes_writes(app: Application) {
    let admin = user("admin").await;
    let staff = user("staff").await;
    let cat = category("Doanh nghiệp").await;

    // 1. Write validation & normalization on POST /_records:
    // Invalid MST -> 422 with localized Vietnamese message that NEVER echoes raw input.
    let bad_secret_input = "0100109105";
    let bad_resp = app
        .post("/admin/_records/customers")
        .acting_as(&admin)
        .json(json!({
            "name": bad_secret_input,
            "sku": "+84 90 123 4567",
            "category_id": cat.id,
            "price": 1_500_000,
            "visible": true
        }))
        .await;
    bad_resp.assert_status(422);
    let bad_body: Value = bad_resp.json();
    assert_schema("ValidationError", &bad_body);
    let name_err = bad_body["errors"]["name"][0].as_str().unwrap();
    assert_eq!(name_err, "Trường Mã số thuế không phải mã số thuế Việt Nam hợp lệ.");
    assert!(
        !bad_resp.text().contains(bad_secret_input),
        "error response must never echo raw invalid value"
    );

    // Valid MST with spaces around hyphen + `+84 90 123 4567` phone -> normalized in DB!
    let created_resp = app
        .post("/admin/_records/customers")
        .acting_as(&admin)
        .json(json!({
            "name": "  0100109106 - 001  ",
            "sku": "+84 90 123 4567",
            "category_id": cat.id,
            "price": 1_500_000,
            "visible": true
        }))
        .await;
    created_resp.assert_status(201);
    let created_key = created_resp.json()["key"].as_str().unwrap().to_owned();

    // Also insert a formula-like record directly in DB to verify CSV formula defusing on ?unmasked=1.
    let formula_rec = product("=CMD()", "0987654321", &cat, None, true).await;

    // 2. Edit form `GET /_records/customers/{key}` receives FULL unmasked normalized values.
    let rec_json: Value = app
        .get(format!("/admin/_records/customers/{created_key}"))
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Record", &rec_json);
    assert_eq!(rec_json["data"]["name"], "0100109106-001");
    assert_eq!(rec_json["data"]["sku"], "0901234567");

    // 3. Inline cell edit `PATCH /_records/customers/{key}/_cell` validates & normalizes `vn_tax_code`.
    let bad_cell = app
        .patch(format!("/admin/_records/customers/{created_key}/_cell"))
        .acting_as(&admin)
        .json(json!({ "column": "name", "value": "0100000050" }))
        .await;
    bad_cell.assert_status(422);
    assert!(!bad_cell.text().contains("0100000050"));

    app.patch(format!("/admin/_records/customers/{created_key}/_cell"))
        .acting_as(&admin)
        .json(json!({ "column": "name", "value": "0101 248 141" }))
        .await
        .assert_ok();

    // 4. `_schema` emits `can_export_unmasked: true` for admin, and omits it for staff.
    let admin_page: Value = app
        .get("/admin/_schema?page=customers")
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Page", &admin_page);
    assert_eq!(admin_page["table"]["csv_export"]["can_export_unmasked"], json!(true));

    let staff_page: Value = app
        .get("/admin/_schema?page=customers")
        .acting_as(&staff)
        .await
        .assert_ok()
        .json();
    assert_schema("Page", &staff_page);
    assert!(staff_page["table"]["csv_export"].get("can_export_unmasked").is_none());

    // 5. Path A: Resource list `_rows` masks both the column AND `description(Product::sku)`.
    let rows_json: Value = app
        .get("/admin/_rows/customers")
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Rows", &rows_json);
    assert!(!rows_json.to_string().contains("0901234567"));
    assert!(rows_json.to_string().contains("090***4567"));

    // 6. Path B: Panel-wide search `GET /_search?q=0901` masks subtitle/title.
    let search_json: Value = app
        .get("/admin/_search?q=0901234567")
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("GlobalSearchResponse", &search_json);
    assert_eq!(search_json["hits"].as_array().unwrap().len(), 1);
    assert_eq!(search_json["hits"][0]["subtitle"], "ĐT: 090***4567");
    assert!(!search_json.to_string().contains("0901234567"));

    // 7. Path C: Dashboard `TableWidget` `GET /_widgets/khach-moi` returns masked values.
    let widget_json: Value = app
        .get("/admin/_widgets/khach-moi")
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("TableWidgetData", &widget_json);
    assert!(!widget_json.to_string().contains("0901234567"));
    assert!(widget_json.to_string().contains("090***4567"));

    // 8. Path D: CustomPage `PageTable` `GET /_pages/bao-cao/_tables/ds-khach` returns masked values.
    let custom_tbl_json: Value = app
        .get("/admin/_pages/bao-cao/_tables/ds-khach")
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Rows", &custom_tbl_json);
    assert!(!custom_tbl_json.to_string().contains("0901234567"));
    assert!(custom_tbl_json.to_string().contains("090***4567"));

    // 9. Path E: View-page `RelationManager` `GET /_relations/categories/{id}/customers/_rows` returns masked values.
    let rel_rows_json: Value = app
        .get(format!("/admin/_relations/categories/{}/customers/_rows", cat.id))
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Rows", &rel_rows_json);
    assert!(!rel_rows_json.to_string().contains("0901234567"));
    assert!(rel_rows_json.to_string().contains("090***4567"));

    // 10. Path F: Default CSV export AND Export selected rows (`?ids[]=`) return masked values.
    let default_csv_resp = app.get("/admin/_export/customers").acting_as(&admin).await;
    default_csv_resp.assert_ok();
    let default_csv = csv_text(default_csv_resp.text());
    assert!(default_csv.contains("090***4567"));
    assert!(!default_csv.contains("0901234567"));

    let selected_csv_resp = app
        .get(format!("/admin/_export/customers?ids[]={created_key}"))
        .acting_as(&admin)
        .await;
    selected_csv_resp.assert_ok();
    let selected_csv = csv_text(selected_csv_resp.text());
    assert!(selected_csv.contains("0101248141,090***4567"));
    assert!(!selected_csv.contains("0901234567"));
    assert!(!selected_csv.contains("098***4321"));

    // 11. Security ordering on `?unmasked=`:
    // Staff without `can_export_unmasked` gets 403 even when passing invalid `unmasked=foo` or invalid `sort=unknown` (`403` beats `422`).
    app.get("/admin/_export/customers?unmasked=1&sort=nonexistent")
        .acting_as(&staff)
        .await
        .assert_status(403);
    app.get("/admin/_export/customers?unmasked=foo&sort=nonexistent")
        .acting_as(&staff)
        .await
        .assert_status(403);

    // Admin with `can_export_unmasked` gets 422 on invalid `?unmasked=foo`.
    let bad_unmasked = app
        .get("/admin/_export/customers?unmasked=foo")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    bad_unmasked.assert_status(422);
    assert!(bad_unmasked.json()["errors"].get("unmasked").is_some());

    // Admin with `?unmasked=1` gets unmasked phone numbers AND formula defusing is still enforced!
    let unmasked_resp = app
        .get(format!(
            "/admin/_export/customers?unmasked=1&ids[]={created_key}&ids[]={}",
            formula_rec.id
        ))
        .acting_as(&admin)
        .await;
    unmasked_resp.assert_ok();
    let unmasked_csv = csv_text(unmasked_resp.text());
    assert!(unmasked_csv.contains("0101248141,0901234567"));
    assert!(unmasked_csv.contains("'=CMD(),0987654321"));
}

struct LeakingUrlCustomerResource;

impl Resource for LeakingUrlCustomerResource {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "leak-url-customers";
    const ICON: Icon = Icon::Users;

    fn label() -> &'static str {
        "khách"
    }
    fn plural_label() -> &'static str {
        "Khách"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        table
            .column(
                TextColumn::make(Product::name)
                    .label("Tên")
                    .url(|p: &Product| Some(format!("/admin/leak-url-customers/{}", p.id))),
            )
            .column(
                TextColumn::make(Product::sku)
                    .label("Điện thoại")
                    .mask_vn_phone()
                    .url(|p: &Product| {
                        if p.price == 1 {
                            Some(format!("tel:{}", p.sku))
                        } else if p.price == 2 {
                            Some(format!("/admin/call?to=%2B84{}", p.sku.trim_start_matches('0')))
                        } else if p.price == 3 {
                            Some(format!("/admin/lookup/{}", p.sku))
                        } else {
                            Some(format!("/admin/leak-url-customers/{}", p.id))
                        }
                    }),
            )
    }
    fn form(form: Form<Product>) -> Form<Product> {
        form.field(TextInput::make(Product::name).label("Tên").required())
            .field(TextInput::make(Product::sku).label("Điện thoại").vn_phone().required())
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
        false
    }
    async fn create(_input: NewProduct) -> laravel::Result<Product> {
        Err(laravel::abort_with(501, "unused"))
    }
    async fn update(record: Product, _input: EditProduct) -> laravel::Result<Product> {
        Ok(record)
    }
    async fn delete(_record: Product) -> laravel::Result<()> {
        Ok(())
    }
}

fn leak_url_app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .path("/admin")
            .access(common::can_use_panel)
            .resource::<LeakingUrlCustomerResource>()
    });
    common::configure_with(provider).create()
}

#[laravel::test(app = leak_url_app)]
async fn masked_column_strips_urls_embedding_raw_encoded_or_digits_only_values(app: Application) {
    let admin = user("admin").await;
    let cat = category("N1").await;
    let r_tel = create!(Product {
        category_id: cat.id,
        name: "Khách Tel",
        sku: "0901234567",
        price: 1,
        visible: true,
    })
    .await
    .unwrap();
    let r_enc = create!(Product {
        category_id: cat.id,
        name: "Khách Enc",
        sku: "0912345678",
        price: 2,
        visible: true,
    })
    .await
    .unwrap();
    let r_raw = create!(Product {
        category_id: cat.id,
        name: "Khách Raw",
        sku: "0987654321",
        price: 3,
        visible: true,
    })
    .await
    .unwrap();
    let r_safe = create!(Product {
        category_id: cat.id,
        name: "Khách Safe",
        sku: "0934567890",
        price: 4,
        visible: true,
    })
    .await
    .unwrap();

    let resp = app.get("/admin/_rows/leak-url-customers").acting_as(&admin).await;
    resp.assert_ok();
    let text = resp.text();
    assert!(!text.contains("0901234567"), "tel: leaked raw phone: {text}");
    assert!(
        !text.contains("912345678"),
        "percent-encoded +84 URL leaked digits: {text}"
    );
    assert!(!text.contains("0987654321"), "path URL leaked raw phone: {text}");
    assert!(!text.contains("0934567890"), "safe row leaked raw phone: {text}");

    let data = resp.json()["data"].as_array().unwrap().clone();
    for (rec_id, expect_sku_url) in [
        (r_tel.id, false),
        (r_enc.id, false),
        (r_raw.id, false),
        (r_safe.id, true),
    ] {
        let key_str = rec_id.to_string();
        let row = data
            .iter()
            .find(|r| r["_key"].as_str() == Some(key_str.as_str()))
            .expect("row present");
        assert_eq!(row["_urls"]["name"], format!("/admin/leak-url-customers/{rec_id}"));
        if expect_sku_url {
            assert_eq!(row["_urls"]["sku"], format!("/admin/leak-url-customers/{rec_id}"));
        } else {
            assert!(
                row["_urls"].get("sku").is_none(),
                "expected leaking sku URL to be dropped on row {rec_id}: {row}"
            );
        }
    }
}
