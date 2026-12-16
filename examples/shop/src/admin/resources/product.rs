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
use crate::models::{Category, Product, Tag, User};
use crate::policies::ProductPolicy;

// docs:start product-resource
pub struct ProductResource;

impl Resource for ProductResource {
    type Model = Product;
    type User = User;
    type CreateInput = ProductCreateInput;
    type UpdateInput = ProductUpdateInput;

    const SLUG: &'static str = "products";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "sản phẩm"
    }

    fn plural_label() -> &'static str {
        "Sản phẩm"
    }

    // docs:start product-table
    fn table(table: Table<Product>) -> Table<Product> {
        table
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
                    .relationship(Category::name)
                    .hide_below(Breakpoint::Md),
            )
            .column(MoneyColumn::make(Product::price).label("Giá").sortable())
            .column(
                NumberColumn::make(Product::stock)
                    .label("Tồn kho")
                    .suffix("cái")
                    .sortable(),
            )
            .column(ToggleColumn::make(Product::is_visible).label("Hiện"))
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
                    .field(TextInput::make(Product::name).label("Tên").column_span(2).required())
                    .field(TextInput::make(Product::sku).label("SKU").mono().required())
                    .field(
                        Select::make(Product::category_id)
                            .label("Danh mục")
                            .relationship(Category::name)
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
                        .field(Toggle::make(Product::is_visible).label("Hiện trên cửa hàng")),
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
                    ),
                // docs:end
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
                    ),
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
        create!(Product {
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
        update!(record { ..input }).await?;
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

    /// Nhãn của sản phẩm: gắn thêm hoặc gỡ ngay trên trang sửa.
    fn relations() -> Vec<RelationManager<Product, User>> {
        vec![
            RelationManager::belongs_to_many::<TagResource, _>("tags", Product::tags, Tag::name)
                .title("Nhãn")
                .into(),
        ]
    }
}

// docs:start product-input
/// Trường khi tạo: chỉ những trường này được ghi.
#[laravel::input(fills = Product)]
#[validate(authenticated)]
pub struct ProductCreateInput {
    #[validate(required, exists(Category::id))]
    pub category_id: u64,
    #[validate(required, max_length(255))]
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
    pub stock: Sometimes<i32>,
    pub is_visible: Sometimes<bool>,
    #[validate(max_length(512))]
    pub image_path: Option<String>,
    #[validate(max_length(10_000))]
    pub description: Option<String>,
    pub specs: Option<serde_json::Value>,
    #[fill(skip)]
    #[validate(max_items(6), each(required, max_length(32)))]
    pub options: Sometimes<Vec<String>>,
    #[fill(skip)]
    #[validate(max_items(5), each(one_of("milk", "egg", "nut", "gluten")))]
    pub allergens: Sometimes<Vec<String>>,
    #[fill(skip)]
    #[validate(max_items(2), each(one_of("web", "pos")))]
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
    #[validate(required, max_length(255))]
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
    pub stock: Sometimes<i32>,
    pub is_visible: Sometimes<bool>,
    #[validate(max_length(512))]
    pub image_path: Sometimes<Option<String>>,
    #[validate(max_length(10_000))]
    pub description: Sometimes<Option<String>>,
    pub specs: Sometimes<Option<serde_json::Value>>,
    #[fill(skip)]
    #[validate(max_items(6), each(required, max_length(32)))]
    pub options: Sometimes<Vec<String>>,
    #[fill(skip)]
    #[validate(max_items(5), each(one_of("milk", "egg", "nut", "gluten")))]
    pub allergens: Sometimes<Vec<String>>,
    #[fill(skip)]
    #[validate(max_items(2), each(one_of("web", "pos")))]
    pub channels: Sometimes<Vec<String>>,
    #[fill(skip)]
    #[validate(max_items(5))]
    pub tag_ids: Sometimes<Vec<String>>,
}
// docs:end
// docs:end
