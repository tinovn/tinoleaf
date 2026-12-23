//! Resource Tinoleaf cho `Product`, sinh bởi `make:tinoleaf-resource --generate` rồi sửa tay: nhãn tiếng
//! Việt, cột và bộ lọc theo thiết kế, form chia hai khối.
//!
//! Không đưa vào bảng, form và input (thêm tay nếu chắc chắn):
//! - `id`: app tự đặt
//! - `created_at`: app tự đặt
//! - `updated_at`: app tự đặt

use laravel::db::{Builder, Json};
use laravel::model::{Column, create, update};
use laravel::time::Timestamp;
use laravel::validation::Sometimes;
use tinoleaf::prelude::*;

use super::TagResource;
use crate::config::admin::Admin;
use crate::models::{Category, Product, Tag, User};
use crate::policies::{CategoryPolicy, ProductPolicy};

// docs:start product-resource
pub struct ProductResource;

impl Resource for ProductResource {
    type Model = Product;
    type User = User;
    type CreateInput = ProductCreateInput;
    type UpdateInput = ProductUpdateInput;

    const SLUG: &'static str = "products";
    const ICON: Icon = Icon::Cube;
    const CONFLICT_CHECK: bool = true;
    const CREATE_ANOTHER: bool = true;

    fn label() -> &'static str {
        "sản phẩm"
    }

    fn plural_label() -> &'static str {
        "Sản phẩm"
    }

    // docs:start product-table
    fn table(table: Table<Product>) -> Table<Product> {
        table
            .customizable()
            .saved_views()
            .tab(TableTab::all("Tất cả"))
            .tab(
                TableTab::<Product, User>::make("active", "Đang bán")
                    .query(|q, _user| q.filter(Product::is_visible.eq(true))),
            )
            .tab(
                TableTab::<Product, User>::make("low-stock", "Sắp hết hàng")
                    .query(|q, _user| q.filter(Product::stock.le(5)))
                    .badge()
                    .badge_color(Color::Danger),
            )
            .column(ImageColumn::make(Product::image_path).label("Ảnh"))
            .column(
                TextColumn::make(Product::name)
                    .label("Sản phẩm")
                    .searchable()
                    .sortable(),
            )
            .column(
                TextColumn::make(Product::sku)
                    .label("SKU")
                    .mono()
                    .searchable()
                    .sortable()
                    .hide_below(Breakpoint::Md),
            )
            .column(
                TextColumn::make(Product::category_id)
                    .label("Danh mục")
                    .belongs_to(Category::name)
                    .sortable()
                    .searchable()
                    .hide_below(Breakpoint::Md),
            )
            // docs:start product-inline-edit
            .column(
                MoneyColumn::make(Product::price)
                    .label("Giá bán")
                    .sortable()
                    .editable()
                    .avg(),
            )
            .column(
                NumberColumn::make(Product::stock)
                    .label("Tồn kho")
                    .suffix("cái")
                    .sortable()
                    .editable()
                    .sum(),
            )
            // docs:end
            .column(ToggleColumn::make(Product::is_visible).label("Hiện"))
            .column(DateColumn::make(Product::updated_at).label("Cập nhật").sortable())
            .default_hidden(["updated_at"])
            .filter(
                SelectFilter::make(Product::category_id)
                    .label("Danh mục")
                    .relationship(Category::name),
            )
            .filter(
                TernaryFilter::make(Product::is_visible)
                    .label("Trên cửa hàng")
                    .true_label("Đang hiện")
                    .false_label("Đang ẩn"),
            )
            .advanced_filters()
            .default_sort(Product::name, SortDirection::Asc)
            .action(ViewAction)
            .action(EditAction)
            .action(DeleteAction)
            .action(RestoreAction)
            .action(ForceDeleteAction)
            .bulk_action(BulkDeleteAction)
            .bulk_action(BulkRestoreAction)
            .bulk_action(BulkForceDeleteAction)
            .export_csv(
                CsvExport::make()
                    .filename("san-pham.csv")
                    .can_export(ProductPolicy::view_any),
            )
            .import_csv(
                CsvImport::<Product, User>::make()
                    .can_import(ProductPolicy::create)
                    .column("name", "Tên", true)
                    .column("sku", "SKU", true)
                    .column("category_id", "ID danh mục", true)
                    .column("price", "Giá bán (VND)", true)
                    .column("stock", "Tồn kho", false),
            )
    }
    // docs:end

    // docs:start product-form
    fn form(form: Form<Product>) -> Form<Product> {
        form.tabs([
            Tab::make("thong-tin", "Thông tin & Giá").icon(Icon::Cube).section(
                Section::make("Thông tin sản phẩm")
                    .columns(3)
                    .field(
                        TextInput::make(Product::name)
                            .label("Tên")
                            .max_length(120)
                            .column_span(2)
                            .required(),
                    )
                    .field(TextInput::make(Product::sku).label("SKU").mono().required())
                    .field(
                        Select::make(Product::category_id)
                            .label("Danh mục")
                            .relationship(Category::name)
                            .keep_on_create_another()
                            .column_span_full()
                            .required(),
                    )
                    .fieldset(
                        Fieldset::make("Giá & Tồn kho")
                            .columns(3)
                            .field(MoneyInput::make(Product::price).label("Giá bán").required())
                            .field(
                                MoneyInput::make(Product::compare_price)
                                    .label("Giá so sánh")
                                    .hint("Giá gạch ngang, để trống nếu không giảm giá."),
                            )
                            .field(NumberInput::make(Product::stock).label("Tồn kho").min(0).suffix("cái"))
                            // docs:start product-disabled-when
                            .field(Toggle::make(Product::on_sale).label("Đang khuyến mãi").default(false))
                            .field(
                                MoneyInput::make(Product::sale_price)
                                    .label("Giá khuyến mãi")
                                    .hint("Chỉ nhập khi bật Đang khuyến mãi.")
                                    .disabled_when(When::eq(Product::on_sale, false)),
                            ),
                        // docs:end
                    )
                    .field(
                        FileUpload::make(Product::image_path)
                            .label("Ảnh sản phẩm")
                            .image()
                            .directory("products")
                            .max_kb(1024)
                            .column_span_full(),
                    ),
            ),
            Tab::make("mo-ta", "Mô tả & Tuỳ chọn")
                .icon(Icon::Sliders)
                .section(
                    Section::make("Mô tả & tuỳ chọn")
                        .field(Textarea::make(Product::description).label("Mô tả"))
                        // docs:start product-json-input
                        .field(
                            JsonInput::make(Product::specs)
                                .label("Thuộc tính kỹ thuật")
                                .hint("Định dạng JSON: khối lượng, đường kính, hướng dẫn bảo quản.")
                                .rows(8)
                                .column_span_full(),
                        )
                        // docs:end
                        .field(
                            TagsInput::make(Product::options)
                                .label("Tuỳ chọn kèm theo")
                                .suggestions(["Ghi chữ", "Nến", "Hộp quà", "Giao nhanh"])
                                .max_items(6)
                                .max_tag_length(32),
                        )
                        .field(
                            CheckboxList::make(Product::channels)
                                .label("Kênh mở bán")
                                .options_with_description([
                                    ("web", "Website cửa hàng", "Đặt giao tận nơi trong ngày"),
                                    ("pos", "Quầy tại tiệm", "Bán trực tiếp tại quầy"),
                                ])
                                .columns(2)
                                .bulk_toggleable(),
                        ),
                )
                // docs:start product-option-groups
                .section(
                    Section::make("Tuỳ chọn sản phẩm")
                        .description("Các nhóm lựa chọn khách có thể chọn khi đặt bánh.")
                        .field(
                            Repeater::make(Product::option_groups)
                                .label("Nhóm lựa chọn")
                                .hint("Nhóm đã có đơn hàng dùng được khoá bởi máy chủ và không thể xoá.")
                                .column_span_full()
                                .add_label("Thêm nhóm lựa chọn")
                                .item_key("code")
                                .item_label("name")
                                .lock_field("locked")
                                .collapsible(true)
                                .cloneable(true)
                                .max_items(10)
                                .columns(2)
                                .field(
                                    TextInput::make_untyped("name")
                                        .label("Tên nhóm")
                                        .required()
                                        .max_length(80),
                                )
                                .field(
                                    Radio::make_untyped("display")
                                        .label("Kiểu hiển thị")
                                        .required()
                                        .disabled_when(When::eq_untyped("locked", true))
                                        .default("buttons")
                                        .buttons()
                                        .option_button("buttons", "Nút chọn", Icon::Blocks, Color::Info)
                                        .option_button("dropdown", "Danh sách thả", Icon::List, Color::Neutral)
                                        .option_button("swatch", "Ô màu", Icon::Tag, Color::Warning),
                                )
                                .field(
                                    TextInput::make_untyped("swatch_note")
                                        .label("Ghi chú ô màu")
                                        .visible_when(When::eq_untyped("display", "swatch"))
                                        .column_span_full(),
                                )
                                // docs:start product-dependent-options
                                .field(
                                    Select::make_untyped("show_if_group")
                                        .label("Hiện khi chọn nhóm")
                                        .hint("Chỉ liệt kê các nhóm đứng trước nhóm này trong cùng biểu mẫu.")
                                        .placeholder("Luôn hiện")
                                        .options_using(|ctx: OptionsContext<User>| async move {
                                            let idx = ctx.item_index.first().copied().unwrap_or(0);
                                            let groups = ctx
                                                .form
                                                .get("option_groups")
                                                .and_then(serde_json::Value::as_array)
                                                .map(Vec::as_slice)
                                                .unwrap_or(&[]);
                                            let choices = groups[..idx.min(groups.len())]
                                                .iter()
                                                .filter_map(|group| {
                                                    let code = group.get("code")?.as_str().filter(|s| !s.is_empty())?;
                                                    let name = group.get("name")?.as_str().filter(|s| !s.is_empty())?;
                                                    Some(Choice::new(code, name))
                                                })
                                                .collect();
                                            Ok(choices)
                                        }),
                                )
                                .field(
                                    Select::make_untyped("show_if_value")
                                        .label("Hiện khi chọn giá trị")
                                        .visible_when(When::filled_untyped("show_if_group"))
                                        .placeholder("Chọn giá trị của nhóm trên")
                                        .searchable()
                                        .depends_on(["show_if_group"])
                                        .options_using(|ctx: OptionsContext<User>| async move {
                                            let target = ctx
                                                .item
                                                .as_ref()
                                                .and_then(|item| item.get("show_if_group"))
                                                .and_then(serde_json::Value::as_str);
                                            let Some(target) = target else {
                                                return Ok(Vec::new());
                                            };
                                            let idx = ctx.item_index.first().copied().unwrap_or(0);
                                            let groups = ctx
                                                .form
                                                .get("option_groups")
                                                .and_then(serde_json::Value::as_array)
                                                .map(Vec::as_slice)
                                                .unwrap_or(&[]);
                                            let choices = groups[..idx.min(groups.len())]
                                                .iter()
                                                .find(|g| {
                                                    g.get("code").and_then(serde_json::Value::as_str) == Some(target)
                                                })
                                                .and_then(|g| g.get("values")?.as_array())
                                                .into_iter()
                                                .flatten()
                                                .filter_map(|val| {
                                                    let code = val.get("code")?.as_str().filter(|s| !s.is_empty())?;
                                                    let label = val.get("label")?.as_str().filter(|s| !s.is_empty())?;
                                                    Some(Choice::new(code, label))
                                                })
                                                .collect();
                                            Ok(choices)
                                        }),
                                )
                                // docs:end
                                .field(
                                    Repeater::make_untyped("values")
                                        .label("Giá trị lựa chọn")
                                        .visible_when(When::is_in_untyped("display", ["buttons", "dropdown"]))
                                        .column_span_full()
                                        .add_label("Thêm giá trị")
                                        .item_key("code")
                                        .item_label("label")
                                        .lock_field("locked")
                                        .min_items(1)
                                        .max_items(30)
                                        .field(
                                            TextInput::make_untyped("label").label("Nhãn").required().max_length(40),
                                        ),
                                ),
                        ),
                )
                // docs:end
                .section(
                    Section::make("Phân loại & hiển thị")
                        .aside()
                        .field(
                            MultiSelect::make(Product::allergens)
                                .label("Chất gây dị ứng")
                                .options([("milk", "Sữa"), ("egg", "Trứng"), ("nut", "Hạt"), ("gluten", "Lúa mì")])
                                .searchable()
                                .max_items(5),
                        )
                        .field(
                            MultiSelect::belongs_to_many("tag_ids", Product::tags, Tag::name)
                                .label("Nhãn")
                                .searchable()
                                .max_items(5),
                        )
                        // docs:start product-hidden-reason
                        .field(
                            Toggle::make(Product::is_visible)
                                .label("Hiện trên cửa hàng")
                                .default(true),
                        )
                        .field(
                            Textarea::make(Product::hidden_reason)
                                .label("Lý do tạm ẩn")
                                .hint("Chỉ hiện khi tắt Hiện trên cửa hàng.")
                                .rows(3)
                                .max_length(500)
                                .visible_when(When::eq(Product::is_visible, false)),
                        ),
                    // docs:end
                ),
        ])
    }
    // docs:end

    fn infolist(infolist: Infolist<Product>) -> Infolist<Product> {
        infolist
            .columns(2)
            .section(
                InfolistSection::make("Thông tin sản phẩm")
                    .columns(2)
                    .entry(
                        ImageEntry::make(Product::image_path)
                            .label("Ảnh sản phẩm")
                            .column_span_full(),
                    )
                    .entry(TextEntry::make(Product::name).label("Tên"))
                    .entry(TextEntry::make(Product::sku).label("SKU").mono().copyable())
                    .entry(
                        TextEntry::make(Product::category_id)
                            .label("Danh mục")
                            .relationship(Category::name),
                    )
                    .entry(
                        TextEntry::make(Product::description)
                            .label("Mô tả")
                            .placeholder("Chưa có mô tả")
                            .column_span_full(),
                    )
                    // docs:start product-json-entry
                    .entry(
                        JsonEntry::make(Product::specs)
                            .label("Thuộc tính kỹ thuật")
                            .placeholder("Chưa có thuộc tính")
                            .column_span_full(),
                    )
                    // docs:end
                    .entry(
                        JsonEntry::make(Product::option_groups)
                            .label("Nhóm lựa chọn")
                            .placeholder("Chưa có nhóm lựa chọn")
                            .column_span_full(),
                    ),
            )
            .section(
                InfolistSection::make("Giá & hiển thị")
                    .aside()
                    .entry(MoneyEntry::make(Product::price).label("Giá bán"))
                    .entry(MoneyEntry::make(Product::compare_price).label("Giá so sánh"))
                    .entry(
                        BooleanEntry::make(Product::on_sale)
                            .label("Đang khuyến mãi")
                            .true_label("Có")
                            .false_label("Không"),
                    )
                    .entry(MoneyEntry::make(Product::sale_price).label("Giá khuyến mãi"))
                    .entry(NumberEntry::make(Product::stock).label("Tồn kho").suffix("cái"))
                    .entry(
                        BooleanEntry::make(Product::is_visible)
                            .label("Trên cửa hàng")
                            .true_label("Đang hiện")
                            .false_label("Đang ẩn"),
                    )
                    .entry(
                        TextEntry::make(Product::hidden_reason)
                            .label("Lý do tạm ẩn")
                            .placeholder("Đang bán bình thường"),
                    )
                    // docs:start product-download-entry
                    .entry(
                        TextEntry::make(Product::image_path)
                            .label("Tải ảnh gốc")
                            .placeholder("Chưa có ảnh")
                            .url(|product: &Product| {
                                product.image_path.as_deref().filter(|path| !path.is_empty()).map(|_| {
                                    let base = laravel::config().section::<Admin>().normalized_path();
                                    format!("{base}/_files/products/{}/image_path", product.id)
                                })
                            })
                            .download(),
                    ),
                // docs:end
            )
    }

    fn globally_searchable_columns() -> &'static [Column<Product, String>] {
        &[Product::name, Product::sku]
    }

    fn global_search_subtitle(record: &Product) -> Option<String> {
        Some(format!("Mã {}", record.sku))
    }

    // docs:start product-access
    fn query(_user: &User) -> Builder<Product> {
        // Mọi sản phẩm, cho ai qua được ProductPolicy.
        Product::query()
    }

    fn can_view_any(user: &User) -> bool {
        ProductPolicy::view_any(user)
    }

    fn can_view(user: &User, record: &Product) -> bool {
        ProductPolicy::view(user, record)
    }

    fn can_create(user: &User) -> bool {
        ProductPolicy::create(user)
    }

    fn can_update(user: &User, record: &Product) -> bool {
        ProductPolicy::update(user, record)
    }

    fn can_delete(user: &User, record: &Product) -> bool {
        ProductPolicy::delete(user, record)
    }

    fn soft_delete_column() -> Option<Column<Product, Option<Timestamp>>> {
        Some(Product::deleted_at)
    }

    fn can_restore(user: &User, record: &Product) -> bool {
        ProductPolicy::restore(user, record)
    }

    fn can_force_delete(user: &User, record: &Product) -> bool {
        ProductPolicy::force_delete(user, record)
    }
    // docs:end

    async fn create(input: ProductCreateInput) -> laravel::Result<Product> {
        let options = input.options.present().cloned().unwrap_or_default();
        let allergens = input.allergens.present().cloned().unwrap_or_default();
        let channels = input.channels.present().cloned().unwrap_or_default();
        let mut option_groups = input.option_groups.clone();
        if let Some(ref mut groups) = option_groups {
            assign_option_group_codes(groups);
        }
        create!(Product {
            option_groups,
            options: Json(options),
            allergens: Json(allergens),
            channels: Json(channels),
            ..input
        })
        .await
    }

    async fn update(mut record: Product, input: ProductUpdateInput) -> laravel::Result<Product> {
        let options = input.options.present().cloned();
        let allergens = input.allergens.present().cloned();
        let channels = input.channels.present().cloned();
        let option_groups = input.option_groups.present().cloned().map(|opt| {
            opt.map(|mut groups| {
                assign_option_group_codes(&mut groups);
                groups
            })
        });
        update!(record { ..input }).await?;
        if let Some(groups) = option_groups {
            update!(record { option_groups: groups }).await?;
        }
        if let Some(values) = options {
            update!(record { options: Json(values) }).await?;
        }
        if let Some(values) = allergens {
            update!(record {
                allergens: Json(values)
            })
            .await?;
        }
        if let Some(values) = channels {
            update!(record { channels: Json(values) }).await?;
        }
        Ok(record)
    }

    async fn delete(record: Product) -> laravel::Result<()> {
        record.delete().await?;
        Ok(())
    }

    fn header_actions() -> Vec<ResourceAction<Product, User>> {
        vec![draft_description_action().into(), view_category_action().into()]
    }

    // docs:start product-tags-empty-action
    /// Nhãn của sản phẩm: gắn thêm hoặc gỡ ngay trên trang sửa.
    fn relations() -> Vec<RelationManager<Product, User>> {
        vec![
            RelationManager::belongs_to_many::<TagResource, _>("tags", Product::tags, Tag::name)
                .title("Nhãn")
                .table(|t| {
                    TagResource::table(t)
                        .empty_state("Sản phẩm chưa có nhãn", Some("Gắn nhãn để lọc sản phẩm nhanh hơn."))
                })
                .empty_action("Xem danh sách nhãn", |_product: &Product| {
                    let base = laravel::config().section::<Admin>().normalized_path();
                    Some(format!("{base}/tags"))
                })
                .into(),
        ]
    }
    // docs:end
}

// docs:start product-link-action
fn view_category_action() -> Action<Product, User> {
    Action::make("view-category", "Xem danh mục")
        .icon(Icon::Tag)
        .can_run(|user, _product: &Product| CategoryPolicy::view_any(user))
        .url(|product: &Product| {
            if product.category_id == 0 {
                return None;
            }
            let base = laravel::config().section::<Admin>().normalized_path();
            Some(format!("{base}/categories/{}/edit", product.category_id))
        })
}
// docs:end

// docs:start product-fill-description
fn draft_description_action() -> Action<Product, User> {
    Action::make("draft-description", "Viết mô tả mẫu")
        .icon(Icon::Doc)
        .color(Color::Info)
        .can_run(ProductPolicy::update)
        .handle(|_ctx, product: Product| async move {
            let category_name = Category::find(product.category_id)
                .await?
                .map_or_else(|| "Tiệm bánh Lá".to_owned(), |c| c.name);
            let draft = format!(
                "{} thuộc danh mục {}. Làm mới mỗi ngày từ nguyên liệu chọn lọc, giao tận nơi trong ngày.",
                product.name, category_name
            );
            let mut fill = serde_json::Map::new();
            fill.insert("description".into(), serde_json::Value::String(draft));
            Ok(ActionOutcome::success("Đã điền mô tả mẫu")
                .body("Kiểm tra lại nội dung và bấm Lưu để cập nhật sản phẩm.")
                .fill_form(fill))
        })
}
// docs:end

// docs:start product-option-group-codes
fn assign_option_group_codes(value: &mut serde_json::Value) {
    let Some(groups) = value.as_array_mut() else {
        return;
    };
    let mut next_group = next_code_number(groups, "g_");
    let mut next_value = groups
        .iter()
        .filter_map(|g| g.get("values").and_then(serde_json::Value::as_array))
        .map(|vals| next_code_number(vals, "v_"))
        .max()
        .unwrap_or(1);

    for group in groups.iter_mut() {
        let Some(obj) = group.as_object_mut() else {
            continue;
        };
        if !has_code(obj) {
            obj.insert("code".into(), serde_json::Value::String(format!("g_{next_group}")));
            next_group += 1;
        }
        if let Some(values) = obj.get_mut("values").and_then(serde_json::Value::as_array_mut) {
            for item in values.iter_mut() {
                if let Some(val_obj) = item.as_object_mut()
                    && !has_code(val_obj)
                {
                    val_obj.insert("code".into(), serde_json::Value::String(format!("v_{next_value}")));
                    next_value += 1;
                }
            }
        }
    }
}

fn has_code(obj: &serde_json::Map<String, serde_json::Value>) -> bool {
    obj.get("code")
        .and_then(serde_json::Value::as_str)
        .is_some_and(|code| !code.is_empty())
}

fn next_code_number(items: &[serde_json::Value], prefix: &str) -> u64 {
    items
        .iter()
        .filter_map(|item| item.get("code")?.as_str()?.strip_prefix(prefix)?.parse::<u64>().ok())
        .max()
        .map_or(1, |max| max + 1)
}
// docs:end

// docs:start product-input
/// Trường khi tạo: chỉ những trường này được ghi.
#[laravel::input(fills = Product)]
#[validate(authenticated)]
pub struct ProductCreateInput {
    #[validate(required, exists(Category::id))]
    pub category_id: u64,
    #[validate(required, max_length(120))]
    pub name: String,
    #[validate(required, max_length(255), unique(Product::sku))]
    pub sku: String,
    #[validate(required, min_value(0))]
    pub price: i64,
    #[validate(min_value(0))]
    pub compare_price: Option<i64>,
    pub on_sale: Sometimes<bool>,
    #[validate(min_value(0))]
    pub sale_price: Option<i64>,
    #[validate(min_value(0))]
    pub stock: Sometimes<i32>,
    pub is_visible: Sometimes<bool>,
    #[validate(max_length(500))]
    pub hidden_reason: Option<String>,
    #[validate(max_length(512))]
    pub image_path: Option<String>,
    #[validate(max_length(10_000))]
    pub description: Option<String>,
    pub specs: Option<serde_json::Value>,
    #[fill(skip)]
    pub option_groups: Option<serde_json::Value>,
    #[fill(skip)]
    #[validate(max_items(6), each(required, max_length(32)))]
    pub options: Sometimes<Vec<String>>,
    #[fill(skip)]
    #[validate(max_items(5), each(one_of(["milk", "egg", "nut", "gluten"])))]
    pub allergens: Sometimes<Vec<String>>,
    #[fill(skip)]
    #[validate(max_items(2), each(one_of(["web", "pos"])))]
    pub channels: Sometimes<Vec<String>>,
    /// Khoá các nhãn, Tinoleaf lưu vào bảng nối `product_tag`.
    #[fill(skip)]
    #[validate(max_items(5))]
    pub tag_ids: Sometimes<Vec<String>>,
}
// docs:end

// docs:start product-update-input
/// Trường khi sửa: trường không gửi lên thì giữ nguyên.
#[laravel::input(fills = Product)]
#[validate(authenticated)]
pub struct ProductUpdateInput {
    #[validate(required, exists(Category::id))]
    pub category_id: Sometimes<u64>,
    #[validate(required, max_length(120))]
    pub name: Sometimes<String>,
    #[validate(required, max_length(255), unique(Product::sku, ignore = route("key")))]
    pub sku: Sometimes<String>,
    #[validate(required, min_value(0))]
    pub price: Sometimes<i64>,
    #[validate(min_value(0))]
    pub compare_price: Sometimes<Option<i64>>,
    pub on_sale: Sometimes<bool>,
    #[validate(min_value(0))]
    pub sale_price: Sometimes<Option<i64>>,
    #[validate(min_value(0))]
    pub stock: Sometimes<i32>,
    pub is_visible: Sometimes<bool>,
    #[validate(max_length(500))]
    pub hidden_reason: Sometimes<Option<String>>,
    #[validate(max_length(512))]
    pub image_path: Sometimes<Option<String>>,
    #[validate(max_length(10_000))]
    pub description: Sometimes<Option<String>>,
    pub specs: Sometimes<Option<serde_json::Value>>,
    #[fill(skip)]
    pub option_groups: Sometimes<Option<serde_json::Value>>,
    #[fill(skip)]
    #[validate(max_items(6), each(required, max_length(32)))]
    pub options: Sometimes<Vec<String>>,
    #[fill(skip)]
    #[validate(max_items(5), each(one_of(["milk", "egg", "nut", "gluten"])))]
    pub allergens: Sometimes<Vec<String>>,
    #[fill(skip)]
    #[validate(max_items(2), each(one_of(["web", "pos"])))]
    pub channels: Sometimes<Vec<String>>,
    #[fill(skip)]
    #[validate(max_items(5))]
    pub tag_ids: Sometimes<Vec<String>>,
}
// docs:end
// docs:end
