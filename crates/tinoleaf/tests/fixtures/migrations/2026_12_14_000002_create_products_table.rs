use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("products", |table| {
            table.id();
            table.string("name");
            table.string("sku").unique();
            table.big_integer("category_id");
            table.big_integer("price");
            table.timestamps();
        })
        .await
}
