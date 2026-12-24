//! `.date_only()` and `.time_only()` of date columns and entries (`schema/v1` 1.23): only the look changes.

mod common;

use common::{
    CategoryResource, EditProduct, NewProduct, Product, ProductResource, User, assert_schema, category, user,
};
use laravel::db::Builder;
use laravel::model::create;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use tinoleaf::prelude::*;

const WORKS: u8 = 0;
const TIME_WITH_LUNAR: u8 = 1;
const EDITED_MONTH: u8 = 2;

struct Visits<const CASE: u8>;

impl<const CASE: u8> Resource for Visits<CASE> {
    type Model = Product;
    type User = User;
    type CreateInput = NewProduct;
    type UpdateInput = EditProduct;
    const SLUG: &'static str = "visits";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "lượt vào"
    }
    fn plural_label() -> &'static str {
        "Lượt vào"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        let at = |label: &str| DateColumn::make(Product::created_at).label(label);
        let table = table
            .column(TextColumn::make(Product::name).label("Khách"))
            .column(match CASE {
                TIME_WITH_LUNAR => at("Giờ vào").time_only().lunar(),
                _ => at("Giờ vào").time_only().sortable(),
            })
            .export_csv(
                CsvExport::make()
                    .filename("visits.csv")
                    .can_export(common::can_use_panel),
            );
        match CASE {
            EDITED_MONTH => table.column(TextColumn::make(Product::sku).label("Tháng").month().editable()),
            _ => table,
        }
    }
    fn form(form: Form<Product>) -> Form<Product> {
        ProductResource::form(form)
    }
    fn infolist(infolist: Infolist<Product>) -> Infolist<Product> {
        infolist.section(
            InfolistSection::make("Lượt vào").entry(DateEntry::make(Product::created_at).label("Khách từ").date_only()),
        )
    }
    fn query(_: &User) -> Builder<Product> {
        Product::query()
    }
    fn can_view_any(user: &User) -> bool {
        ProductResource::can_view_any(user)
    }
    fn can_view(user: &User, record: &Product) -> bool {
        ProductResource::can_view(user, record)
    }
    fn can_create(user: &User) -> bool {
        ProductResource::can_create(user)
    }
    fn can_update(user: &User, record: &Product) -> bool {
        ProductResource::can_update(user, record)
    }
    fn can_delete(user: &User, record: &Product) -> bool {
        ProductResource::can_delete(user, record)
    }
    async fn create(input: NewProduct) -> laravel::Result<Product> {
        ProductResource::create(input).await
    }
    async fn update(record: Product, input: EditProduct) -> laravel::Result<Product> {
        ProductResource::update(record, input).await
    }
    async fn delete(record: Product) -> laravel::Result<()> {
        ProductResource::delete(record).await
    }
}

fn panel<const CASE: u8>() -> Panel<User> {
    Panel::make("admin")
        .timezone("Asia/Ho_Chi_Minh")
        .access(common::can_use_panel)
        .resource::<Visits<CASE>>()
        .resource::<CategoryResource>()
}

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(panel::<WORKS>);
    common::configure_with(provider).create()
}

#[laravel::test(app = app)]
async fn a_part_changes_the_look_and_not_the_value(app: Application) {
    let admin = user("admin").await;
    let kind = category("Khách").await;
    // By the clock alone the later visit comes first: 01:00 on the 24th against 09:00 on the 23rd in Vietnam.
    for (name, at) in [("Bảo", "2026-12-23T18:00:00Z"), ("Hà", "2026-12-23T02:00:00Z")] {
        let at: Timestamp = at.parse().unwrap();
        create!(Product {
            name: name,
            sku: name,
            category_id: kind.id,
            price: 0,
            visible: true,
            created_at: at
        })
        .await
        .unwrap();
    }

    let page = app.get("/admin/_schema?page=visits").acting_as(&admin).await.json();
    assert_schema("Page", &page);
    let column = &page["table"]["columns"][1];
    assert_eq!(
        (&column["format"], &column["part"]),
        (&"datetime".into(), &"time".into())
    );

    let rows = app
        .get("/admin/_rows/visits?sort=created_at&dir=asc")
        .acting_as(&admin)
        .await;
    rows.assert_ok();
    let rows = rows.json();
    let shown: Vec<_> = rows["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| (row["name"].as_str().unwrap(), row["created_at"].as_str().unwrap()))
        .collect();
    assert_eq!(shown, [("Hà", "2026-12-23T02:00:00Z"), ("Bảo", "2026-12-23T18:00:00Z")]);

    let file = app
        .get("/admin/_export/visits?sort=created_at&dir=asc")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    file.assert_ok();
    let file = file.text();
    assert!(file.contains("2026-12-23") || file.contains("2026-12-24"), "{file}");
}

#[test]
fn parts_that_cannot_be_shown_do_not_boot() {
    let error = panel::<TIME_WITH_LUNAR>().check().unwrap_err().to_string();
    assert!(error.contains(".time_only()") && error.contains(".lunar()"), "{error}");
    let error = panel::<EDITED_MONTH>().check().unwrap_err().to_string();
    assert!(error.contains(".month()"), "{error}");
}
