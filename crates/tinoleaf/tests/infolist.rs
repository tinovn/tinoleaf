//! Infolist, entry builders, ViewAction and boot checks: default labels, option keys, exact equality with
//! `page.all-kinds.json` and `page.shop-order-view.json`, and `Panel::check` validation rules.

use laravel::db::Builder;
use laravel::model::{Model, model};
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use serde_json::{Value, json};
use tinoleaf::InfolistEntry;
use tinoleaf::prelude::*;

#[model]
pub struct Customer {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct Order {
    pub id: u64,
    pub code: String,
    pub customer_id: Option<u64>,
    pub status: String,
    pub paid: bool,
    pub placed_at: Timestamp,
    pub items_count: u32,
    pub total: i64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct Item {
    pub id: u64,
    pub title: String,
    pub weight: f64,
    pub amount: i64,
    pub state: String,
    pub enabled: bool,
    pub due_on: Date,
    pub owner_id: u64,
    pub starts_at: Timestamp,
    pub metadata: Option<Value>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct Owner {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

pub struct Staff {
    pub is_admin: bool,
}

#[laravel::input]
#[validate(authenticated)]
pub struct DummyInput {
    #[validate(required)]
    pub name: String,
}

fn not_called<T>() -> laravel::Result<T> {
    Err(laravel::abort_with(501, "not called in this test"))
}

fn admin(user: &Staff) -> bool {
    user.is_admin
}

fn fixture(name: &str) -> Value {
    let path = format!("{}/../../schema/v1/fixtures/{name}.json", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap()
}

fn to_value<T: serde::Serialize>(value: &T) -> Value {
    serde_json::to_value(value).unwrap()
}

fn entry<M: Model>(entry: impl Into<InfolistEntry<M>>) -> Value {
    to_value(&Infolist::new().entry(entry).schema().sections[0].entries[0])
}

#[test]
fn new_entries_take_their_label_from_the_column_name() {
    assert_eq!(
        entry(TextEntry::make(Order::code)),
        json!({"type": "text", "name": "code", "label": "Code"})
    );
    assert_eq!(
        entry(TextEntry::make(Order::customer_id).relationship(Customer::name)),
        json!({"type": "text", "name": "customer.name", "label": "Customer"})
    );
    assert_eq!(
        entry(NumberEntry::make(Order::items_count)),
        json!({"type": "number", "name": "items_count", "label": "Items count"})
    );
    assert_eq!(
        entry(MoneyEntry::make(Order::total)),
        json!({"type": "money", "name": "total", "label": "Total", "currency": "VND"})
    );
    assert_eq!(
        entry(
            BadgeEntry::make(Order::status)
                .option("new", "Mới", Color::Neutral)
                .plain()
        ),
        json!({"type": "badge", "name": "status", "label": "Status", "plain": true, "options": [
            {"value": "new", "label": "Mới", "color": "neutral"}
        ]})
    );
    assert_eq!(
        entry(BadgeEntry::make(Order::status)),
        json!({"type": "badge", "name": "status", "label": "Status", "options": []})
    );
    assert_eq!(
        entry(BooleanEntry::make(Order::paid)),
        json!({"type": "boolean", "name": "paid", "label": "Paid"})
    );
    assert_eq!(
        entry(DateEntry::make(Order::placed_at)),
        json!({"type": "date", "name": "placed_at", "label": "Placed at", "format": "datetime"})
    );
    assert_eq!(
        entry(DateEntry::make(Item::due_on)),
        json!({"type": "date", "name": "due_on", "label": "Due on", "format": "date"})
    );
}

#[test]
fn each_entry_option_adds_only_its_own_key() {
    let code = || TextEntry::make(Order::code);
    assert_eq!(
        entry(code().label("Mã đơn")),
        json!({"type": "text", "name": "code", "label": "Mã đơn"})
    );
    assert_eq!(
        entry(code().mono()),
        json!({"type": "text", "name": "code", "label": "Code", "mono": true})
    );
    assert_eq!(
        entry(code().copyable()),
        json!({"type": "text", "name": "code", "label": "Code", "copyable": true})
    );
    assert_eq!(
        entry(code().placeholder("Trống")),
        json!({"type": "text", "name": "code", "label": "Code", "placeholder": "Trống"})
    );
    assert_eq!(
        entry(code().column_span_full()),
        json!({"type": "text", "name": "code", "label": "Code", "span": "full"})
    );

    let count = || NumberEntry::make(Order::items_count);
    assert_eq!(
        entry(count().decimals(1)),
        json!({"type": "number", "name": "items_count", "label": "Items count", "decimals": 1})
    );
    assert_eq!(
        entry(count().suffix("món")),
        json!({"type": "number", "name": "items_count", "label": "Items count", "suffix": "món"})
    );

    let total = || MoneyEntry::make(Order::total);
    assert_eq!(
        entry(total().currency("USD")),
        json!({"type": "money", "name": "total", "label": "Total", "currency": "USD"})
    );
    assert_eq!(
        entry(total().decimals(2)),
        json!({"type": "money", "name": "total", "label": "Total", "currency": "VND", "decimals": 2})
    );

    assert_eq!(
        entry(
            BadgeEntry::make(Order::status)
                .option("new", "Chờ xử lý", Color::Warning)
                .option("done", "Hoàn tất", Color::Success)
        ),
        json!({
            "type": "badge",
            "name": "status",
            "label": "Status",
            "options": [
                {"value": "new", "label": "Chờ xử lý", "color": "warning"},
                {"value": "done", "label": "Hoàn tất", "color": "success"}
            ]
        })
    );

    let paid = || BooleanEntry::make(Order::paid);
    assert_eq!(
        entry(paid().true_label("Đã thanh toán")),
        json!({"type": "boolean", "name": "paid", "label": "Paid", "true_label": "Đã thanh toán"})
    );
    assert_eq!(
        entry(paid().false_label("Chưa thanh toán")),
        json!({"type": "boolean", "name": "paid", "label": "Paid", "false_label": "Chưa thanh toán"})
    );
    assert_eq!(
        entry(DateEntry::make(Item::due_on).label("Hạn").column_span_full()),
        json!({"type": "date", "name": "due_on", "label": "Hạn", "format": "date", "span": "full"})
    );
}

#[test]
fn view_action_serializes_as_view_row_action() {
    let table = Table::<Order>::new()
        .column(TextColumn::make(Order::code))
        .action(ViewAction)
        .action(EditAction)
        .action(DeleteAction);
    assert_eq!(
        to_value(&table.schema())["actions"],
        json!([{"type": "view"}, {"type": "edit"}, {"type": "delete"}])
    );
}

#[test]
fn infolist_equals_the_all_kinds_fixture() {
    let infolist = Infolist::<Item>::new()
        .columns(2)
        .section(
            InfolistSection::make("All entries")
                .description("One of each.")
                .columns(2)
                .entry(
                    TextEntry::make(Item::title)
                        .mono()
                        .copyable()
                        .placeholder("Untitled")
                        .url(|item: &Item| Some(format!("/admin/_files/items/{}/file", item.id)))
                        .download(),
                )
                .entry(NumberEntry::make(Item::weight).decimals(2).suffix("kg"))
                .entry(MoneyEntry::make(Item::amount).currency("USD").decimals(2).in_words())
                .entry(BadgeEntry::make(Item::state).option("on", "On", Color::Success))
                .entry(BooleanEntry::make(Item::enabled).true_label("Yes").false_label("No"))
                .entry(DateEntry::make(Item::due_on).label("Due").column_span_full().lunar())
                .entry(JsonEntry::make(Item::metadata).column_span_full().placeholder("Empty"))
                .entry(
                    AppEntry::new("demo.record", |_: &Item, _: &String| ())
                        .name("host_panel")
                        .label("Host component"),
                ),
        )
        .section(
            InfolistSection::make("Meta")
                .aside()
                .entry(DateEntry::make(Item::starts_at).label("Starts")),
        );
    // page.all-kinds.json also carries v1.5 image entry (tested in tests/uploads.rs);
    // compare the built infolist entry subset here.
    let mut expected_infolist = fixture("page.all-kinds")["infolist"].clone();
    for section in expected_infolist["sections"].as_array_mut().unwrap() {
        let entries = section["entries"].as_array_mut().unwrap();
        entries.retain(|e| e["type"].as_str() != Some("image"));
    }
    assert_eq!(to_value(&infolist.schema()), expected_infolist);
}

#[test]
fn order_infolist_equals_the_shop_order_view_fixture() {
    let infolist = Infolist::<Order>::new()
        .columns(2)
        .section(
            InfolistSection::make("Thông tin đơn hàng")
                .columns(2)
                .entry(TextEntry::make(Order::code).label("Mã đơn").mono().copyable())
                .entry(
                    TextEntry::make(Order::customer_id)
                        .label("Khách hàng")
                        .relationship(Customer::name)
                        .placeholder("Khách lẻ"),
                )
                .entry(
                    BadgeEntry::make(Order::status)
                        .label("Trạng thái")
                        .option("new", "Chờ xử lý", Color::Warning)
                        .option("ship", "Đang giao", Color::Info)
                        .option("done", "Hoàn tất", Color::Success)
                        .option("cancel", "Đã huỷ", Color::Danger),
                )
                .entry(
                    BooleanEntry::make(Order::paid)
                        .label("Thanh toán")
                        .true_label("Đã thanh toán")
                        .false_label("Chưa thanh toán"),
                )
                .entry(DateEntry::make(Order::placed_at).label("Đặt lúc").column_span_full()),
        )
        .section(
            InfolistSection::make("Giá trị đơn")
                .aside()
                .entry(NumberEntry::make(Order::items_count).label("Số món").suffix("món"))
                .entry(MoneyEntry::make(Order::total).label("Tổng tiền")),
        );
    assert_eq!(
        to_value(&infolist.schema()),
        fixture("page.shop-order-view")["infolist"]
    );
}

#[test]
fn empty_infolist_reports_is_empty() {
    assert!(Infolist::<Order>::new().is_empty());
    assert!(
        Infolist::<Order>::new()
            .section(InfolistSection::make("Empty"))
            .is_empty()
    );
    assert!(!Infolist::<Order>::new().entry(TextEntry::make(Order::code)).is_empty());
}

macro_rules! check_resource {
    ($name:ident, $model:ident, $slug:literal, $table:expr, $infolist:expr) => {
        struct $name;

        impl Resource for $name {
            type Model = $model;
            type User = Staff;
            type CreateInput = DummyInput;
            type UpdateInput = DummyInput;
            const SLUG: &'static str = $slug;
            const ICON: Icon = Icon::Cube;

            fn label() -> &'static str {
                "mục"
            }
            fn plural_label() -> &'static str {
                "Mục"
            }
            fn table(table: Table<$model>) -> Table<$model> {
                $table(table)
            }
            fn form(form: Form<$model>) -> Form<$model> {
                form
            }
            fn infolist(infolist: Infolist<$model>) -> Infolist<$model> {
                $infolist(infolist)
            }
            fn query(_user: &Staff) -> Builder<$model> {
                $model::query()
            }
            fn can_view_any(user: &Staff) -> bool {
                user.is_admin
            }
            fn can_view(user: &Staff, _record: &$model) -> bool {
                user.is_admin
            }
            fn can_create(user: &Staff) -> bool {
                user.is_admin
            }
            fn can_update(user: &Staff, _record: &$model) -> bool {
                user.is_admin
            }
            fn can_delete(user: &Staff, _record: &$model) -> bool {
                user.is_admin
            }
            async fn create(_input: DummyInput) -> laravel::Result<$model> {
                not_called()
            }
            async fn update(_record: $model, _input: DummyInput) -> laravel::Result<$model> {
                not_called()
            }
            async fn delete(_record: $model) -> laravel::Result<()> {
                not_called()
            }
        }
    };
}

check_resource!(
    OwnerResource,
    Owner,
    "owners",
    |t: Table<Owner>| t.column(TextColumn::make(Owner::name)),
    |i: Infolist<Owner>| i
);

check_resource!(
    ViewWithoutInfolist,
    Item,
    "items",
    |t: Table<Item>| t.column(TextColumn::make(Item::title)).action(ViewAction),
    |i: Infolist<Item>| i
);

check_resource!(
    BadInfolistColumns,
    Item,
    "items",
    |t: Table<Item>| t.column(TextColumn::make(Item::title)),
    |i: Infolist<Item>| i.columns(4).entry(TextEntry::make(Item::title))
);

check_resource!(
    BadSectionColumns,
    Item,
    "items",
    |t: Table<Item>| t.column(TextColumn::make(Item::title)),
    |i: Infolist<Item>| i.section(
        InfolistSection::make("Main")
            .columns(0)
            .entry(TextEntry::make(Item::title))
    )
);

check_resource!(
    EmptyInfolistSection,
    Item,
    "items",
    |t: Table<Item>| t.column(TextColumn::make(Item::title)),
    |i: Infolist<Item>| i.section(InfolistSection::make("Empty"))
);

check_resource!(
    MissingRelationTarget,
    Item,
    "items",
    |t: Table<Item>| t.column(TextColumn::make(Item::title)).action(ViewAction),
    |i: Infolist<Item>| i.entry(TextEntry::make(Item::owner_id).relationship(Owner::name))
);

#[test]
fn panel_check_rejects_view_action_without_infolist() {
    let err = Panel::make("admin")
        .access(admin)
        .resource::<ViewWithoutInfolist>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("ViewAction"), "{err}");
    assert!(err.contains("fn infolist"), "{err}");
}

#[test]
fn panel_check_rejects_invalid_infolist_columns_and_empty_sections() {
    let err_cols = Panel::make("admin")
        .access(admin)
        .resource::<BadInfolistColumns>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err_cols.contains("columns(4)"), "{err_cols}");

    let err_sec_cols = Panel::make("admin")
        .access(admin)
        .resource::<BadSectionColumns>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err_sec_cols.contains("columns(0)"), "{err_sec_cols}");

    let err_empty = Panel::make("admin")
        .access(admin)
        .resource::<EmptyInfolistSection>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err_empty.contains("has no entry"), "{err_empty}");
}

#[test]
fn panel_check_verifies_infolist_entry_relationships() {
    let err = Panel::make("admin")
        .access(admin)
        .resource::<MissingRelationTarget>()
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("relationship to `Owner` through `owner_id`"), "{err}");

    Panel::make("admin")
        .access(admin)
        .resource::<OwnerResource>()
        .resource::<MissingRelationTarget>()
        .check()
        .expect("panel with target resource should pass");
}
