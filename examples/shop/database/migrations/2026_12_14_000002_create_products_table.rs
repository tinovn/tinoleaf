use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("products", |table| {
            table.id();
            table.foreign_id("category_id").constrained().restrict_on_delete();
            table.string("name");
            table.string("sku").unique();
            // Đồng, không có phần lẻ.
            table.big_integer("price");
            table.big_integer("compare_price").nullable();
            table.integer("stock").default(0);
            table.boolean("is_visible").default(true);
            table.text("description").nullable();
            table.timestamps();

            table.index(["category_id", "name"]);
        })
        .await
}
