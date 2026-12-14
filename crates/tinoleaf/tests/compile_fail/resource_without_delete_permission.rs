use laravel::model::model;
use laravel::time::Timestamp;
use tinoleaf::prelude::*;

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
    pub stock: i64,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

pub struct Staff;

#[laravel::input]
#[validate(authenticated)]
pub struct NameInput {
    #[validate(required)]
    pub name: String,
}

pub struct ProductResource;

impl Resource for ProductResource {
    type Model = Product;
    type User = Staff;
    type CreateInput = NameInput;
    type UpdateInput = NameInput;
    const SLUG: &'static str = "products";
    const ICON: Icon = Icon::Cube;

    fn label() -> &'static str {
        "sản phẩm"
    }
    fn plural_label() -> &'static str {
        "Sản phẩm"
    }
    fn table(table: Table<Product>) -> Table<Product> {
        table
    }
    fn form(form: Form<Product>) -> Form<Product> {
        form
    }
    fn query(_user: &Staff) -> laravel::db::Builder<Product> {
        Product::query()
    }
    fn can_view_any(_user: &Staff) -> bool {
        true
    }
    fn can_view(_user: &Staff, _record: &Product) -> bool {
        true
    }
    fn can_create(_user: &Staff) -> bool {
        true
    }
    fn can_update(_user: &Staff, _record: &Product) -> bool {
        true
    }
    async fn create(_input: NameInput) -> laravel::Result<Product> {
        unimplemented!()
    }
    async fn update(record: Product, _input: NameInput) -> laravel::Result<Product> {
        Ok(record)
    }
    async fn delete(_record: Product) -> laravel::Result<()> {
        Ok(())
    }
}

fn main() {}
