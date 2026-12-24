//! Column, filter and field builders: default labels come from the column name, every option adds only its
//! own key, and whole tables and forms equal the schema v1 fixtures.

use laravel::db::{Builder, Json};
use laravel::model::{BelongsToMany, Model, model};
use laravel::time::Timestamp;
use laravel::time::civil::Date;
use serde_json::{Value, json};
use tinoleaf::prelude::*;
use tinoleaf::{FormField, TableColumn, TableFilter};

#[model]
pub struct Category {
    pub id: u64,
    pub name: String,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

#[model]
pub struct Product {
    pub id: u64,
    pub name: String,
    pub sku: String,
    pub category_id: u64,
    pub description: Option<String>,
    pub price: i64,
    pub compare_at_price: Option<i64>,
    pub stock: i64,
    pub visible: bool,
    pub published_at: Option<Timestamp>,
    pub serving_options: Option<Json<Vec<String>>>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

/// One column of each kind, as `page.all-kinds.json` needs.
#[model]
pub struct Item {
    pub id: u64,
    pub title: String,
    pub subtitle: String,
    pub phone: String,
    pub weight: f64,
    pub amount: i64,
    pub state: String,
    pub sub_state: Option<String>,
    pub enabled: bool,
    pub due_on: Date,
    pub owner_id: u64,
    pub notes: String,
    pub starts_at: Timestamp,
    pub allergens: Json<Vec<String>>,
    pub related_codes: Option<Json<Vec<String>>>,
    pub channels: Json<Vec<String>>,
    pub tier: String,
    pub serving_options: Option<Json<Vec<String>>>,
    pub summary: String,
    pub priority: i64,
    pub reference: String,
    pub tab_note: String,
    pub metadata: Option<Value>,
    pub option_groups: Option<Value>,
    pub position: i32,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to_many]
    pub tags: BelongsToMany<Tag>,
}

#[model]
pub struct Tag {
    pub id: u64,
    pub name: String,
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
pub struct NameInput {
    #[validate(required)]
    pub name: String,
}

fn not_called<T>() -> laravel::Result<T> {
    Err(laravel::abort_with(501, "not called in this test"))
}

macro_rules! resource {
    ($resource:ident, $model:ident, $slug:literal, $table:expr, $form:expr) => {
        pub struct $resource;

        impl Resource for $resource {
            type Model = $model;
            type User = Staff;
            type CreateInput = NameInput;
            type UpdateInput = NameInput;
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
                $form(form)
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
            async fn create(_input: NameInput) -> laravel::Result<$model> {
                not_called()
            }
            async fn update(_record: $model, _input: NameInput) -> laravel::Result<$model> {
                not_called()
            }
            async fn delete(_record: $model) -> laravel::Result<()> {
                not_called()
            }
        }
    };
}

resource!(
    FilterOptionsLast,
    Item,
    "filter-options-last",
    |t: Table<Item>| t.filter(
        SelectFilter::make(Item::owner_id)
            .relationship(Owner::name)
            .options([("1", "An")])
    ),
    |f| f
);
resource!(
    FilterRelationLast,
    Item,
    "filter-relation-last",
    |t: Table<Item>| t.filter(
        SelectFilter::make(Item::owner_id)
            .options([("1", "An")])
            .relationship(Owner::name)
    ),
    |f| f
);

resource!(SelectOptionsLast, Item, "select-options-last", |t| t, |f: Form<
    Item,
>| f.field(
    Select::make(Item::owner_id)
        .relationship(Owner::name)
        .options([("1", "An")])
));
resource!(SelectRelationLast, Item, "select-relation-last", |t| t, |f: Form<
    Item,
>| f.field(
    Select::make(Item::owner_id)
        .options([("1", "An")])
        .relationship(Owner::name)
));

resource!(MultiSelectNoOptions, Item, "ms-no-opts", |t| t, |f: Form<Item>| f
    .field(MultiSelect::make(Item::allergens)));
resource!(MultiSelectBadBounds, Item, "ms-bad-bounds", |t| t, |f: Form<Item>| {
    f.field(
        MultiSelect::make(Item::allergens)
            .options([("milk", "Milk")])
            .min_items(4)
            .max_items(2),
    )
});
resource!(MultiSelectRelMissing, Item, "ms-rel-missing", |t| t, |f: Form<Item>| {
    f.field(MultiSelect::belongs_to_many("tag_ids", Item::tags, Tag::name))
});
resource!(MultiSelectOptionsLast, Item, "ms-opts-last", |t| t, |f: Form<Item>| {
    f.field(MultiSelect::belongs_to_many("tag_ids", Item::tags, Tag::name).options([("1", "A")]))
});
resource!(CheckboxEmptyOptions, Item, "cb-empty", |t| t, |f: Form<Item>| f
    .field(CheckboxList::make(Item::channels)));
resource!(CheckboxBadColumns, Item, "cb-bad-cols", |t| t, |f: Form<Item>| f.field(
    CheckboxList::make(Item::channels).options([("web", "Web")]).columns(4)
));
resource!(RadioEmptyOptions, Item, "radio-empty", |t| t, |f: Form<Item>| f
    .field(Radio::make(Item::tier)));
resource!(TagsBadMaxItems, Item, "tags-bad-max", |t| t, |f: Form<Item>| f
    .field(TagsInput::make(Item::serving_options).max_items(101)));
resource!(TagsZeroLen, Item, "tags-zero-len", |t| t, |f: Form<Item>| f
    .field(TagsInput::make(Item::serving_options).max_tag_length(0)));
resource!(FormColsZero, Item, "form-cols-0", |t| t, |f: Form<Item>| f
    .columns(0)
    .field(TextInput::make(Item::title)));
resource!(FormColsFive, Item, "form-cols-5", |t| t, |f: Form<Item>| f
    .columns(5)
    .field(TextInput::make(Item::title)));
resource!(FormColsFourOk, Item, "form-cols-4", |t| t, |f: Form<Item>| f
    .columns(4)
    .section(
        Section::make("Main")
            .columns(3)
            .field(TextInput::make(Item::title).column_span(2))
            .fieldset(
                Fieldset::make("Group")
                    .columns(4)
                    .field(TextInput::make(Item::notes).column_span(3))
            )
    ));
resource!(SectionColsFive, Item, "sec-cols-5", |t| t, |f: Form<Item>| f
    .section(Section::make("Main").columns(5).field(TextInput::make(Item::title))));
resource!(FieldsetColsZero, Item, "fs-cols-0", |t| t, |f: Form<Item>| f.section(
    Section::make("Main").fieldset(Fieldset::make("Group").columns(0).field(TextInput::make(Item::title)))
));
resource!(FieldSpanZero, Item, "span-0", |t| t, |f: Form<Item>| f
    .field(TextInput::make(Item::title).column_span(0)));
resource!(FieldSpanFive, Item, "span-5", |t| t, |f: Form<Item>| f
    .field(TextInput::make(Item::title).column_span(5)));
resource!(MixSectionsAndTabs, Item, "mix-tabs", |t| t, |f: Form<Item>| f
    .section(Section::make("Root").field(TextInput::make(Item::title)))
    .tabs([
        Tab::make("info", "Info").section(Section::make("Sub").field(TextInput::make(Item::notes)))
    ]));
resource!(EmptySectionForm, Item, "empty-sec", |t| t, |f: Form<Item>| f
    .section(Section::make("Empty")));
resource!(EmptyTabForm, Item, "empty-tab", |t| t, |f: Form<Item>| f
    .tabs([Tab::make("info", "Info")]));
resource!(EmptyTabLabel, Item, "empty-tab-lbl", |t| t, |f: Form<Item>| f
    .tabs([Tab::make("info", "   ").field(TextInput::make(Item::title))]));
resource!(BadTabSlug, Item, "bad-tab-slug", |t| t, |f: Form<Item>| f
    .tabs([Tab::make("Tab_1", "Info").field(TextInput::make(Item::title))]));
resource!(DuplicateTabId, Item, "dup-tab-id", |t| t, |f: Form<Item>| f.tabs([
    Tab::make("info", "Info 1").field(TextInput::make(Item::title)),
    Tab::make("info", "Info 2").field(TextInput::make(Item::notes)),
]));
resource!(EmptyFieldsetForm, Item, "empty-fs", |t| t, |f: Form<Item>| f
    .section(Section::make("Main").fieldset(Fieldset::make("Empty"))));
resource!(EmptyFieldsetTitle, Item, "empty-fs-title", |t| t, |f: Form<Item>| f
    .section(
        Section::make("Main").fieldset(Fieldset::make(" ").field(TextInput::make(Item::title)))
    ));
resource!(DuplicateFieldAcrossTabs, Item, "dup-field-tabs", |t| t, |f: Form<
    Item,
>| f.tabs([
    Tab::make("first", "First")
        .section(Section::make("A").fieldset(Fieldset::make("Group").field(TextInput::make(Item::title)))),
    Tab::make("second", "Second").section(Section::make("B").field(TextInput::make(Item::title))),
]));

fn admin(user: &Staff) -> bool {
    user.is_admin
}

/// `check()` of a panel holding only resource `R`: a relationship left in `R` fails, as `Owner` has no
/// resource there.
fn check_alone<R: Resource<User = Staff>>() -> Result<(), String> {
    Panel::make("admin")
        .access(admin)
        .resource::<R>()
        .check()
        .map_err(|error| error.to_string())
}

fn fixture(name: &str) -> Value {
    let path = format!("{}/../../schema/v1/fixtures/{name}.json", env!("CARGO_MANIFEST_DIR"));
    serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap()
}

fn to_value<T: serde::Serialize>(value: &T) -> Value {
    serde_json::to_value(value).unwrap()
}

fn column<M: Model>(column: impl Into<TableColumn<M>>) -> Value {
    to_value(&Table::new().column(column).schema().columns[0])
}

fn filter<M: Model>(filter: impl Into<TableFilter<M>>) -> Value {
    to_value(&Table::new().filter(filter).schema().filters[0])
}

fn field<M: Model>(field: impl Into<FormField<M>>) -> Value {
    to_value(&Form::new().field(field).schema().sections[0].fields[0])
}

#[test]
fn new_columns_take_their_label_from_the_column_name() {
    assert_eq!(
        column(NumberColumn::make(Product::stock)),
        json!({"type": "number", "name": "stock", "label": "Stock"})
    );
    assert_eq!(
        column(MoneyColumn::make(Product::compare_at_price)),
        json!({"type": "money", "name": "compare_at_price", "label": "Compare at price", "currency": "VND"})
    );
    assert_eq!(
        column(BadgeColumn::make(Product::category_id)),
        json!({"type": "badge", "name": "category_id", "label": "Category", "options": []})
    );
    assert_eq!(
        column(ToggleColumn::make(Product::visible)),
        json!({"type": "toggle", "name": "visible", "label": "Visible"})
    );
    assert_eq!(
        column(DateColumn::make(Product::published_at)),
        json!({"type": "date", "name": "published_at", "label": "Published at", "format": "datetime"})
    );
    assert_eq!(
        column(DateColumn::make(Item::due_on)),
        json!({"type": "date", "name": "due_on", "label": "Due on", "format": "date"})
    );
}

#[test]
fn each_column_option_adds_only_its_own_key() {
    let stock = || NumberColumn::make(Product::stock);
    assert_eq!(
        column(stock().decimals(1)),
        json!({"type": "number", "name": "stock", "label": "Stock", "decimals": 1})
    );
    assert_eq!(
        column(stock().suffix("cái")),
        json!({"type": "number", "name": "stock", "label": "Stock", "suffix": "cái"})
    );
    let price = || MoneyColumn::make(Product::price);
    assert_eq!(
        column(price().currency("USD")),
        json!({"type": "money", "name": "price", "label": "Price", "currency": "USD"})
    );
    assert_eq!(
        column(price().decimals(2)),
        json!({"type": "money", "name": "price", "label": "Price", "currency": "VND", "decimals": 2})
    );
    assert_eq!(
        column(
            BadgeColumn::make(Item::state)
                .option("on", "Bật", Color::Success)
                .option("off", "Tắt", Color::Neutral)
        ),
        json!({"type": "badge", "name": "state", "label": "State", "options": [
            {"value": "on", "label": "Bật", "color": "success"},
            {"value": "off", "label": "Tắt", "color": "neutral"}
        ]})
    );
    // A kind or a group is no status: the label alone, filtered and exported as before.
    let plain = json!({"type": "badge", "name": "state", "label": "State", "plain": true, "options": [
        {"value": "on", "label": "Bật", "color": "neutral"}
    ]});
    assert_eq!(
        column(
            BadgeColumn::make(Item::state)
                .option("on", "Bật", Color::Neutral)
                .plain()
        ),
        plain
    );
    assert_eq!(
        column(
            ToggleColumn::make(Product::visible)
                .label("Hiện")
                .sortable()
                .hide_below(Breakpoint::Md)
        ),
        json!({"type": "toggle", "name": "visible", "label": "Hiện", "sortable": true, "hide_below": "md"})
    );
    // Every kind of column takes every breakpoint, and the schema knows each.
    for (breakpoint, value) in [(Breakpoint::Md, "md"), (Breakpoint::Lg, "lg"), (Breakpoint::Xl, "xl")] {
        for column in [
            column(TextColumn::make(Product::name).hide_below(breakpoint)),
            column(NumberColumn::make(Product::stock).hide_below(breakpoint)),
            column(MoneyColumn::make(Product::price).hide_below(breakpoint)),
            column(
                BadgeColumn::make(Item::state)
                    .option("on", "Bật", Color::Success)
                    .hide_below(breakpoint),
            ),
            column(ToggleColumn::make(Product::visible).hide_below(breakpoint)),
        ] {
            assert_eq!(column["hide_below"], value, "{column}");
        }
    }
}

#[test]
fn per_page_is_left_to_the_server_until_set() {
    assert_eq!(Table::<Product>::new().schema().per_page, None);
    assert_eq!(Table::<Product>::new().per_page(50).schema().per_page, Some(50));
}

#[test]
fn new_filters_take_their_label_from_the_column_name() {
    let category = json!({"type": "select", "name": "category_id", "label": "Category"});
    assert_eq!(filter(SelectFilter::make(Product::category_id)), category);
    assert_eq!(
        filter(SelectFilter::make(Product::category_id).relationship(Category::name)),
        category
    );
    assert_eq!(
        filter(TernaryFilter::make(Product::visible)),
        json!({"type": "ternary", "name": "visible", "label": "Visible"})
    );
}

#[test]
fn each_filter_option_adds_only_its_own_key() {
    let state = || SelectFilter::make(Item::state);
    assert_eq!(
        filter(state().label("Trạng thái")),
        json!({"type": "select", "name": "state", "label": "Trạng thái"})
    );
    assert_eq!(
        filter(state().options([("on", "Bật"), ("off", "Tắt")])),
        json!({"type": "select", "name": "state", "label": "State", "options": [
            {"value": "on", "label": "Bật"},
            {"value": "off", "label": "Tắt"}
        ]})
    );
    assert_eq!(
        filter(state().searchable()),
        json!({"type": "select", "name": "state", "label": "State", "searchable": true})
    );
    assert_eq!(
        filter(state().chips()),
        json!({"type": "select", "name": "state", "label": "State", "display": "chips"})
    );
    let visible = || TernaryFilter::make(Product::visible);
    assert_eq!(
        filter(visible().label("Hiện")),
        json!({"type": "ternary", "name": "visible", "label": "Hiện"})
    );
    assert_eq!(
        filter(visible().true_label("Đang hiện")),
        json!({"type": "ternary", "name": "visible", "label": "Visible", "true_label": "Đang hiện"})
    );
    assert_eq!(
        filter(visible().false_label("Đang ẩn")),
        json!({"type": "ternary", "name": "visible", "label": "Visible", "false_label": "Đang ẩn"})
    );
}

#[test]
fn the_later_of_options_and_relationship_wins_in_a_select_filter() {
    let owner = || SelectFilter::make(Item::owner_id);
    assert_eq!(
        filter(owner().options([("1", "An")]).relationship(Owner::name)),
        json!({"type": "select", "name": "owner_id", "label": "Owner"})
    );
    assert_eq!(
        filter(owner().relationship(Owner::name).options([("1", "An")])),
        json!({"type": "select", "name": "owner_id", "label": "Owner", "options": [{"value": "1", "label": "An"}]})
    );
    assert_eq!(check_alone::<FilterOptionsLast>(), Ok(()));
    let error = check_alone::<FilterRelationLast>().unwrap_err();
    assert!(error.contains("relationship to `Owner` through `owner_id`"), "{error}");
}

#[test]
fn new_fields_take_their_label_from_the_column_name() {
    assert_eq!(
        field(Textarea::make(Product::description)),
        json!({"type": "textarea", "name": "description", "label": "Description"})
    );
    let category = json!({"type": "select", "name": "category_id", "label": "Category"});
    assert_eq!(field(Select::make(Product::category_id)), category);
    assert_eq!(
        field(Select::make(Product::category_id).relationship(Category::name)),
        category
    );
    assert_eq!(
        field(Toggle::make(Product::visible)),
        json!({"type": "toggle", "name": "visible", "label": "Visible"})
    );
    assert_eq!(
        field(NumberInput::make(Product::stock)),
        json!({"type": "number", "name": "stock", "label": "Stock"})
    );
    assert_eq!(
        field(MoneyInput::make(Product::compare_at_price)),
        json!({"type": "money", "name": "compare_at_price", "label": "Compare at price", "currency": "VND", "min": 0})
    );
    assert_eq!(
        field(DatePicker::make(Item::due_on)),
        json!({"type": "date", "name": "due_on", "label": "Due on"})
    );
    assert_eq!(
        field(DateTimePicker::make(Product::published_at)),
        json!({"type": "datetime", "name": "published_at", "label": "Published at"})
    );
}

#[test]
fn each_field_option_adds_only_its_own_key() {
    let notes = |key: &str, value: Value| {
        let mut expected = json!({"type": "textarea", "name": "notes", "label": "Notes"});
        expected[key] = value;
        expected
    };
    let textarea = || Textarea::make(Item::notes);
    assert_eq!(field(textarea().max_length(500)), notes("max_length", json!(500)));
    assert_eq!(field(textarea().rows(3)), notes("rows", json!(3)));
    assert_eq!(field(textarea().default("Ghi chú")), notes("default", json!("Ghi chú")));

    let state = |key: &str, value: Value| {
        let mut expected = json!({"type": "select", "name": "state", "label": "State"});
        expected[key] = value;
        expected
    };
    let select = || Select::make(Item::state);
    assert_eq!(
        field(select().options([("on", "Bật")])),
        state("options", json!([{"value": "on", "label": "Bật"}]))
    );
    assert_eq!(field(select().searchable()), state("searchable", json!(true)));
    assert_eq!(field(select().default("on")), state("default", json!("on")));

    assert_eq!(
        field(Toggle::make(Item::enabled).default(false)),
        json!({"type": "toggle", "name": "enabled", "label": "Enabled", "default": false})
    );

    let weight = |key: &str, value: Value| {
        let mut expected = json!({"type": "number", "name": "weight", "label": "Weight"});
        expected[key] = value;
        expected
    };
    let number = || NumberInput::make(Item::weight);
    assert_eq!(field(number().min(0)), weight("min", json!(0)));
    assert_eq!(field(number().max(99.5)), weight("max", json!(99.5)));
    assert_eq!(field(number().step(0.5)), weight("step", json!(0.5)));
    assert_eq!(field(number().suffix("kg")), weight("suffix", json!("kg")));
    assert_eq!(field(number().default(1.0)), weight("default", json!(1)));

    let amount = |key: &str, value: Value| {
        let mut expected = json!({"type": "money", "name": "amount", "label": "Amount", "currency": "VND", "min": 0});
        expected[key] = value;
        expected
    };
    let money = || MoneyInput::make(Item::amount);
    assert_eq!(field(money().currency("USD")), amount("currency", json!("USD")));
    assert_eq!(field(money().decimals(2)), amount("decimals", json!(2)));
    assert_eq!(field(money().min(-500)), amount("min", json!(-500)));
    assert_eq!(field(money().max(100_000)), amount("max", json!(100_000)));
    assert_eq!(field(money().default(5_000)), amount("default", json!(5_000)));

    assert_eq!(
        field(
            DatePicker::make(Item::due_on)
                .label("Hạn")
                .required()
                .disabled()
                .hint("Gợi ý")
                .placeholder("dd/mm/yyyy")
                .column_span_full()
        ),
        json!({
            "type": "date", "name": "due_on", "label": "Hạn", "required": true, "disabled": true,
            "hint": "Gợi ý", "placeholder": "dd/mm/yyyy", "span": "full"
        })
    );
}

#[test]
fn the_later_of_options_and_relationship_wins_in_a_select_field() {
    let owner = || Select::make(Item::owner_id);
    assert_eq!(
        field(owner().options([("1", "An")]).relationship(Owner::name)),
        json!({"type": "select", "name": "owner_id", "label": "Owner"})
    );
    assert_eq!(
        field(owner().relationship(Owner::name).options([("1", "An")])),
        json!({"type": "select", "name": "owner_id", "label": "Owner", "options": [{"value": "1", "label": "An"}]})
    );
    assert_eq!(check_alone::<SelectOptionsLast>(), Ok(()));
    let error = check_alone::<SelectRelationLast>().unwrap_err();
    assert!(error.contains("relationship to `Owner` through `owner_id`"), "{error}");
}

#[test]
fn the_product_table_equals_the_list_fixture() {
    let table = Table::<Product>::new()
        .column(
            TextColumn::make(Product::name)
                .label("Sản phẩm")
                .description(Product::sku)
                .sortable()
                .searchable(),
        )
        .column(
            TextColumn::make(Product::sku)
                .label("Mã sản phẩm")
                .mono()
                .copyable()
                .searchable()
                .hide_below(Breakpoint::Lg),
        )
        .column(
            TextColumn::make(Product::category_id)
                .relationship(Category::name)
                .label("Danh mục")
                .hide_below(Breakpoint::Md),
        )
        .column(MoneyColumn::make(Product::price).label("Giá bán").sortable())
        .column(
            NumberColumn::make(Product::stock)
                .label("Tồn kho")
                .suffix("cái")
                .sortable(),
        )
        .column(ToggleColumn::make(Product::visible).label("Hiện"))
        .filter(
            SelectFilter::make(Product::category_id)
                .relationship(Category::name)
                .label("Danh mục")
                .searchable(),
        )
        .filter(
            TernaryFilter::make(Product::visible)
                .label("Hiện")
                .true_label("Đang hiện")
                .false_label("Đang ẩn"),
        )
        .action(EditAction)
        .action(DeleteAction)
        .bulk_action(BulkDeleteAction)
        .default_sort(Product::name, SortDirection::Asc)
        .empty_state("Chưa có sản phẩm", Some("Bấm Thêm sản phẩm để tạo sản phẩm đầu tiên."));
    assert_eq!(to_value(&table.schema()), fixture("page.shop-products-list")["table"]);
}

#[test]
fn the_product_form_equals_the_create_fixture() {
    let form = Form::<Product>::new()
        .columns(2)
        .section(
            Section::make("Thông tin")
                .field(
                    TextInput::make(Product::name)
                        .label("Tên sản phẩm")
                        .required()
                        .max_length(120)
                        .column_span_full(),
                )
                .field(
                    TextInput::make(Product::sku)
                        .label("Mã sản phẩm")
                        .required()
                        .max_length(32)
                        .mono()
                        .hint("Không trùng với sản phẩm khác."),
                )
                .field(
                    Select::make(Product::category_id)
                        .relationship(Category::name)
                        .label("Danh mục")
                        .required()
                        .searchable(),
                )
                .field(
                    Textarea::make(Product::description)
                        .label("Mô tả")
                        .max_length(2000)
                        .rows(5)
                        .column_span_full(),
                ),
        )
        .section(
            Section::make("Giá và kho")
                .field(MoneyInput::make(Product::price).label("Giá bán").required().min(0))
                .field(
                    MoneyInput::make(Product::compare_at_price)
                        .label("Giá so sánh")
                        .min(0)
                        .hint("Để trống nếu không giảm giá."),
                )
                .field(
                    NumberInput::make(Product::stock)
                        .label("Tồn kho")
                        .required()
                        .min(0)
                        .step(1)
                        .suffix("cái")
                        .default(0),
                ),
        )
        .section(
            Section::make("Hiển thị")
                .aside()
                .field(Toggle::make(Product::visible).label("Hiện trên cửa hàng").default(true))
                .field(DateTimePicker::make(Product::published_at).label("Mở bán từ")),
        );
    assert_eq!(to_value(&form.schema()), fixture("page.shop-products-create")["form"]);
}

#[test]
fn every_kind_equals_the_all_kinds_fixture() {
    let table = Table::<Item>::new()
        .column(
            TextColumn::make(Item::title)
                .sortable()
                .searchable()
                .hide_below(Breakpoint::Md)
                .description(Item::subtitle)
                .mono()
                .copyable()
                .limit(60)
                .url(|item: &Item| Some(format!("/admin/items/{}", item.id))),
        )
        .column(
            TextColumn::make(Item::phone)
                .hide_below(Breakpoint::Xl)
                .mono()
                .mask_vn_phone(),
        )
        .column(
            NumberColumn::make(Item::weight)
                .decimals(2)
                .suffix("kg")
                .sum()
                .min()
                .max(),
        )
        .column(
            MoneyColumn::make(Item::amount)
                .currency("USD")
                .decimals(2)
                .sum()
                .avg()
                .in_words(),
        )
        .column(BadgeColumn::make(Item::state).option("on", "On", Color::Success))
        .column(ToggleColumn::make(Item::enabled))
        .column(DateColumn::make(Item::due_on).label("Due").lunar())
        .filter(
            SelectFilter::make(Item::state)
                .options([("on", "On"), ("off", "Off")])
                .chips()
                .default("on"),
        )
        .filter(SelectFilter::make(Item::owner_id).relationship(Owner::name))
        .filter(TernaryFilter::make(Item::enabled).default(false))
        .filter(
            DateRangeFilter::make(Item::due_on)
                .label("Due range")
                .default_range("2026-12-01", "2026-12-31")
                .min_date("2026-01-01")
                .max_date("2027-12-31")
                .presets(),
        )
        .advanced_filter_fields([
            FilterField::text(Item::title),
            FilterField::money(Item::amount).currency("USD"),
            FilterField::select(Item::state).options([("on", "On"), ("off", "Off")]),
            FilterField::boolean(Item::enabled),
        ])
        .action(EditAction)
        .action(DeleteAction)
        .bulk_action(BulkDeleteAction)
        .default_sort(Item::due_on, SortDirection::Desc)
        .per_page(50)
        .empty_state("No items", None)
        .empty_action("View categories", "/admin/categories")
        .reorderable(Item::position);
    let form = Form::<Item>::new()
        .section(
            Section::make("All fields")
                .description("One of each.")
                .field(
                    TextInput::make(Item::title)
                        .required()
                        .disabled()
                        .hint("Hint")
                        .placeholder("Placeholder")
                        .column_span_full()
                        .default("x")
                        .email()
                        .max_length(10)
                        .mono()
                        .suffix("@"),
                )
                .field(TextInput::make(Item::phone).vn_phone().vn_phone_e164())
                .field(
                    Textarea::make(Item::notes)
                        .disabled_when(When::eq(Item::enabled, false))
                        .visible_when(When::eq(Item::state, "on"))
                        .max_length(500)
                        .rows(3),
                )
                .field(Select::make(Item::state).options([("on", "On")]).default("on"))
                .field(Select::make(Item::owner_id).relationship(Owner::name).searchable())
                .field(
                    Select::make(Item::sub_state)
                        .label("Sub-state")
                        .searchable()
                        .options_using(|_ctx: OptionsContext<Staff>| async move { Ok(Vec::new()) })
                        .depends_on(["state"]),
                )
                .field(Toggle::make(Item::enabled).default(false))
                .field(NumberInput::make(Item::weight).min(0).max(99.5).step(0.5).suffix("kg"))
                .field(
                    MoneyInput::make(Item::amount)
                        .currency("USD")
                        .decimals(2)
                        .min(0)
                        .max(100_000)
                        .in_words(),
                )
                .field(
                    DatePicker::make(Item::due_on)
                        .label("Due")
                        .disabled_when(When::not_in(Item::state, ["on"]))
                        .lunar(),
                )
                .field(
                    DateTimePicker::make(Item::starts_at)
                        .label("Starts")
                        .disabled_when(When::blank(Item::notes))
                        .lunar(),
                )
                .field(
                    JsonInput::make(Item::metadata)
                        .disabled_when(When::eq(Item::weight, 0))
                        .hint("Valid JSON text.")
                        .placeholder("{\n  \"key\": \"value\"\n}")
                        .column_span_full()
                        .default("{}")
                        .rows(10),
                ),
        )
        .section(
            Section::make("Multi-value fields")
                .field(
                    MultiSelect::make(Item::allergens)
                        .options([("milk", "Milk"), ("nut", "Nut")])
                        .searchable()
                        .min_items(1)
                        .max_items(5)
                        .default(["milk"]),
                )
                .field(
                    MultiSelect::belongs_to_many("tag_ids", Item::tags, Tag::name)
                        .label("Tags")
                        .searchable(),
                )
                .field(
                    MultiSelect::make(Item::related_codes)
                        .label("Related codes")
                        .searchable()
                        .options_using(|_ctx: OptionsContext<Staff>| async move { Ok(Vec::new()) })
                        .depends_on(["state"]),
                )
                .field(
                    CheckboxList::make(Item::channels)
                        .option_with_description("web", "Web", "Online store")
                        .option("pos", "POS")
                        .columns(2)
                        .bulk_toggleable()
                        .min_items(1)
                        .max_items(2)
                        .default(["web"]),
                )
                .field(
                    Radio::make(Item::tier)
                        .option_with_description("standard", "Standard", "Basic benefits")
                        .option("vip", "VIP")
                        .cards()
                        .default("standard"),
                )
                .field(
                    TagsInput::make(Item::serving_options)
                        .suggestions(["Candle", "Gift box"])
                        .max_items(6)
                        .max_tag_length(32)
                        .default(["Candle"]),
                )
                .field(
                    Repeater::make(Item::option_groups)
                        .hint("Up to 2 nested levels.")
                        .column_span_full()
                        .default([serde_json::from_value::<RepeaterItem>(json!({
                            "name": "Size",
                            "display": "buttons",
                            "values": [{ "label": "Medium" }],
                        }))
                        .unwrap()])
                        .add_label("Add group")
                        .item_key("code")
                        .item_label("name")
                        .lock_field("locked")
                        .collapsible(true)
                        .cloneable(true)
                        .min_items(0)
                        .max_items(10)
                        .columns(2)
                        .field(
                            TextInput::make_untyped("name")
                                .label("Group name")
                                .required()
                                .max_length(80),
                        )
                        .field(
                            Select::make_untyped("display")
                                .label("Display")
                                .required()
                                .disabled_when(When::eq_untyped("locked", true))
                                .default("buttons")
                                .options([("buttons", "Buttons"), ("swatch", "Swatch")]),
                        )
                        .field(
                            Repeater::make_untyped("values")
                                .label("Values")
                                .visible_when(When::eq_untyped("display", "buttons"))
                                .column_span_full()
                                .item_key("code")
                                .item_label("label")
                                .lock_field("locked")
                                .min_items(1)
                                .max_items(30)
                                .field(
                                    TextInput::make_untyped("label")
                                        .label("Label")
                                        .required()
                                        .max_length(40),
                                ),
                        ),
                ),
        )
        .section(
            Section::make("Layout section")
                .columns(3)
                .field(TextInput::make(Item::summary).column_span(2))
                .fieldset(
                    Fieldset::make("Grouped fields")
                        .columns(2)
                        .field(NumberInput::make(Item::priority).column_span(1))
                        .field(TextInput::make(Item::reference).column_span(3)),
                ),
        )
        .tabs([Tab::make("general", "General").icon(Icon::Sliders).section(
            Section::make("Tab section").columns(4).fieldset(
                Fieldset::make("Tab fieldset")
                    .columns(2)
                    .field(TextInput::make(Item::tab_note).column_span(4)),
            ),
        )]);
    let expected = fixture("page.all-kinds");
    let got_table = to_value(&table.schema());
    // page.all-kinds.json also carries v1.5 image column (tested in tests/uploads.rs) and v1.15
    // form-enriched `editable` specs (tested in tests/inline_cell_edit.rs); compare the standalone
    // built column subset here.
    let expected_built_columns: Vec<Value> = expected["table"]["columns"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|c| c["type"].as_str() != Some("image"))
        .map(|c| {
            let mut col = c.clone();
            if let Some(obj) = col.as_object_mut() {
                obj.remove("editable");
            }
            col
        })
        .collect();
    assert_eq!(got_table["columns"].as_array().unwrap(), &expected_built_columns);
    assert_eq!(got_table["filters"], expected["table"]["filters"]);
    assert_eq!(got_table["default_sort"], expected["table"]["default_sort"]);
    assert_eq!(got_table["per_page"], expected["table"]["per_page"]);
    assert_eq!(got_table["empty_state"], expected["table"]["empty_state"]);
    assert_eq!(got_table["reorderable"], expected["table"]["reorderable"]);
    assert_eq!(got_table["advanced_filters"], expected["table"]["advanced_filters"]);
    // page.all-kinds.json also carries v1.2 actions (`view`, `custom`, `header_actions`) whose builders
    // live in other tasks; check the v1.0 action subset here.
    let expected_v10_actions: Vec<&Value> = expected["table"]["actions"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|a| matches!(a["type"].as_str(), Some("edit" | "delete")))
        .collect();
    assert_eq!(
        got_table["actions"].as_array().unwrap().iter().collect::<Vec<_>>(),
        expected_v10_actions
    );
    let expected_v10_bulk: Vec<&Value> = expected["table"]["bulk_actions"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|a| a["type"].as_str() == Some("bulk_delete"))
        .collect();
    assert_eq!(
        got_table["bulk_actions"].as_array().unwrap().iter().collect::<Vec<_>>(),
        expected_v10_bulk
    );
    // page.all-kinds.json also carries v1.5 file_upload (tested in tests/uploads.rs) and
    // v1.20 P11 form flags whose builders land in P11; compare the built subset here.
    let mut expected_form = expected["form"].clone();
    if let Some(obj) = expected_form.as_object_mut() {
        obj.remove("create_another");
        obj.remove("no_unsaved_warning");
        obj.remove("no_floating_save_bar");
    }
    for section in expected_form["sections"].as_array_mut().unwrap() {
        let fields = section["fields"].as_array_mut().unwrap();
        fields.retain(|f| f["type"].as_str() != Some("file_upload") && f["buttons"] != json!(true));
        for field in fields.iter_mut() {
            if let Some(obj) = field.as_object_mut() {
                obj.remove("no_character_count");
                obj.remove("keep_on_create_another");
            }
        }
    }
    assert_eq!(to_value(&form.schema()), expected_form);
}

#[test]
fn the_tabbed_product_form_equals_the_tabs_fixture() {
    let form = Form::<Product>::new().columns(2).tabs(
        Tabs::new()
            .tab(
                Tab::make("thong-tin", "Thông tin & Giá").icon(Icon::Cube).section(
                    Section::make("Chi tiết sản phẩm")
                        .columns(3)
                        .field(
                            TextInput::make(Product::name)
                                .label("Tên sản phẩm")
                                .required()
                                .max_length(120)
                                .column_span(2),
                        )
                        .field(
                            TextInput::make(Product::sku)
                                .label("Mã sản phẩm")
                                .required()
                                .max_length(32)
                                .mono()
                                .column_span(1),
                        )
                        .fieldset(
                            Fieldset::make("Giá & Tồn kho")
                                .columns(3)
                                .field(MoneyInput::make(Product::price).label("Giá bán").required().min(0))
                                .field(MoneyInput::make(Product::compare_at_price).label("Giá so sánh").min(0))
                                .field(
                                    NumberInput::make(Product::stock)
                                        .label("Tồn kho")
                                        .required()
                                        .min(0)
                                        .step(1)
                                        .suffix("cái")
                                        .default(0),
                                ),
                        ),
                ),
            )
            .tab(
                Tab::make("hien-thi", "Hiển thị & Tuỳ chọn")
                    .icon(Icon::Sliders)
                    .section(
                        Section::make("Cửa hàng")
                            .columns(2)
                            .field(
                                TagsInput::make(Product::serving_options)
                                    .label("Tuỳ chọn phục vụ")
                                    .column_span_full()
                                    .suggestions(["Nến", "Hộp quà"])
                                    .max_items(6),
                            )
                            .field(Toggle::make(Product::visible).label("Hiện trên cửa hàng").default(true))
                            .field(DateTimePicker::make(Product::published_at).label("Mở bán từ")),
                    ),
            ),
    );
    let got = to_value(&form.schema());
    assert_eq!(got, fixture("page.shop-product-form-tabs")["form"]);
    assert_eq!(got["sections"], json!([]));
    assert_eq!(got["tabs"][0]["sections"][0]["fields"], json!([]));
    assert!(got["tabs"][1]["sections"][0].get("items").is_none());
}

#[test]
fn form_layout_boot_checks() {
    assert_eq!(check_alone::<FormColsFourOk>(), Ok(()));
    assert!(
        check_alone::<FormColsZero>()
            .unwrap_err()
            .contains("columns(0) must be 1, 2, 3 or 4")
    );
    assert!(
        check_alone::<FormColsFive>()
            .unwrap_err()
            .contains("columns(5) must be 1, 2, 3 or 4")
    );
    assert!(
        check_alone::<SectionColsFive>()
            .unwrap_err()
            .contains("section 1 columns(5) must be 1, 2, 3 or 4")
    );
    assert!(
        check_alone::<FieldsetColsZero>()
            .unwrap_err()
            .contains("fieldset `Group` columns(0) must be 1, 2, 3 or 4")
    );
    assert!(
        check_alone::<FieldSpanZero>()
            .unwrap_err()
            .contains("field `title` column_span(0) must be 1, 2, 3 or 4")
    );
    assert!(
        check_alone::<FieldSpanFive>()
            .unwrap_err()
            .contains("field `title` column_span(5) must be 1, 2, 3 or 4")
    );
    assert!(
        check_alone::<MixSectionsAndTabs>()
            .unwrap_err()
            .contains("cannot mix top-level sections/fields with `tabs(..)`")
    );
    assert!(
        check_alone::<EmptySectionForm>()
            .unwrap_err()
            .contains("section 1 has no field")
    );
    assert!(
        check_alone::<EmptyTabForm>()
            .unwrap_err()
            .contains("tab `info` has no section")
    );
    assert!(
        check_alone::<EmptyTabLabel>()
            .unwrap_err()
            .contains("tab `info` label cannot be empty")
    );
    assert!(
        check_alone::<BadTabSlug>()
            .unwrap_err()
            .contains("tab id `Tab_1` must use lowercase letters, digits and `-`")
    );
    assert!(
        check_alone::<DuplicateTabId>()
            .unwrap_err()
            .contains("two tabs use the id `info`")
    );
    assert!(
        check_alone::<EmptyFieldsetForm>()
            .unwrap_err()
            .contains("fieldset `Empty` has no field")
    );
    assert!(
        check_alone::<EmptyFieldsetTitle>()
            .unwrap_err()
            .contains("fieldset 1 title cannot be empty")
    );
    assert!(
        check_alone::<DuplicateFieldAcrossTabs>()
            .unwrap_err()
            .contains("duplicate field `title`")
    );
}

#[test]
fn multi_value_field_builders_and_boot_checks() {
    assert_eq!(
        field(MultiSelect::make(Item::allergens).options([("milk", "Sữa")])),
        json!({
            "type": "multi_select",
            "name": "allergens",
            "label": "Allergens",
            "options": [{"value": "milk", "label": "Sữa"}]
        })
    );
    assert_eq!(
        field(
            CheckboxList::make(Item::channels)
                .options_with_description([("web", "Website", "Giao trong ngày"), ("pos", "Quầy", "")])
        ),
        json!({
            "type": "checkbox_list",
            "name": "channels",
            "label": "Channels",
            "options": [
                {"value": "web", "label": "Website", "description": "Giao trong ngày"},
                {"value": "pos", "label": "Quầy"}
            ]
        })
    );
    assert_eq!(
        field(Radio::make(Item::tier).options([("regular", "Thường"), ("vip", "Thân thiết")])),
        json!({
            "type": "radio",
            "name": "tier",
            "label": "Tier",
            "options": [
                {"value": "regular", "label": "Thường"},
                {"value": "vip", "label": "Thân thiết"}
            ]
        })
    );
    assert_eq!(
        field(TagsInput::make(Item::serving_options)),
        json!({
            "type": "tags",
            "name": "serving_options",
            "label": "Serving options"
        })
    );

    assert!(
        check_alone::<MultiSelectNoOptions>()
            .unwrap_err()
            .contains("multi_select `allergens`")
    );
    assert!(
        check_alone::<MultiSelectBadBounds>()
            .unwrap_err()
            .contains("min_items(4) cannot exceed max_items(2)")
    );
    assert!(
        check_alone::<MultiSelectRelMissing>()
            .unwrap_err()
            .contains("the panel has no resource for `Tag`")
    );
    assert_eq!(check_alone::<MultiSelectOptionsLast>(), Ok(()));
    assert!(
        check_alone::<CheckboxEmptyOptions>()
            .unwrap_err()
            .contains("checkbox_list `channels` needs at least one option")
    );
    assert!(
        check_alone::<CheckboxBadColumns>()
            .unwrap_err()
            .contains("columns(4) must be 1, 2 or 3")
    );
    assert!(
        check_alone::<RadioEmptyOptions>()
            .unwrap_err()
            .contains("radio `tier` needs at least one option")
    );
    assert!(
        check_alone::<TagsBadMaxItems>()
            .unwrap_err()
            .contains("max_items(101) must be between 1 and 100")
    );
    assert!(
        check_alone::<TagsZeroLen>()
            .unwrap_err()
            .contains("max_tag_length must be at least 1")
    );
}
