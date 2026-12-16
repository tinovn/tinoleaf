//! Tồn kho: nhân viên kho chỉ sửa số lượng tồn của sản phẩm; tên, giá và việc thêm, xoá sản phẩm làm ở
//! panel quản trị.

use laravel::db::Builder;
use laravel::model::update;
use laravel::validation::Sometimes;
use tinoleaf::prelude::*;

use crate::models::{Product, User};
use crate::policies::WarehousePolicy;

pub struct StockResource;

impl Resource for StockResource {
    type Model = Product;
    type User = User;
    type CreateInput = NoProductInput;
    type UpdateInput = StockUpdateInput;

    const SLUG: &'static str = "stock";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "tồn kho"
    }

    fn plural_label() -> &'static str {
        "Tồn kho"
    }

    // docs:start stock-filter-default
    fn table(table: Table<Product>) -> Table<Product> {
        table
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
                    .hide_below(Breakpoint::Md),
            )
            .column(
                NumberColumn::make(Product::stock)
                    .label("Tồn kho")
                    .suffix("cái")
                    .sortable(),
            )
            .filter(
                TernaryFilter::make(Product::is_visible)
                    .label("Trên cửa hàng")
                    .true_label("Đang hiện")
                    .false_label("Đang ẩn")
                    .default(true),
            )
            .default_sort(Product::stock, SortDirection::Asc)
            .action(EditAction)
    }
    // docs:end

    fn form(form: Form<Product>) -> Form<Product> {
        form.field(
            NumberInput::make(Product::stock)
                .label("Tồn kho")
                .min(0)
                .suffix("cái")
                .required(),
        )
    }

    fn query(_user: &User) -> Builder<Product> {
        // Sản phẩm chưa vào thùng rác.
        Product::query().filter(Product::deleted_at.is_null())
    }

    fn can_view_any(user: &User) -> bool {
        WarehousePolicy::view_panel(user)
    }

    fn can_view(user: &User, _record: &Product) -> bool {
        WarehousePolicy::view_panel(user)
    }

    fn can_create(_user: &User) -> bool {
        false
    }

    fn can_update(user: &User, _record: &Product) -> bool {
        WarehousePolicy::view_panel(user)
    }

    fn can_delete(_user: &User, _record: &Product) -> bool {
        false
    }

    async fn create(_input: NoProductInput) -> laravel::Result<Product> {
        Err(laravel::abort(403))
    }

    async fn update(mut record: Product, input: StockUpdateInput) -> laravel::Result<Product> {
        update!(record { ..input }).await?;
        Ok(record)
    }

    async fn delete(_record: Product) -> laravel::Result<()> {
        Err(laravel::abort(403))
    }
}

/// Sản phẩm không tạo ở panel này.
#[laravel::input(fills = Product)]
#[validate(authenticated)]
pub struct NoProductInput {}

/// Chỉ số lượng tồn được ghi.
#[laravel::input(fills = Product)]
#[validate(authenticated)]
pub struct StockUpdateInput {
    #[validate(required, min_value(0), max_value(1_000_000))]
    pub stock: Sometimes<i32>,
}
