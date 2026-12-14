use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("orders", |table| {
            table.id();
            table.string("code").unique();
            table.foreign_id("customer_id").nullable().constrained().null_on_delete();
            table.integer("items_count");
            // Đồng, không có phần lẻ.
            table.big_integer("total");
            table.string("status").default("new");
            table.timestamp("placed_at");
            table.timestamps();

            table.index(["status", "placed_at"]);
            table.index(["customer_id", "placed_at"]);
        })
        .await
}
