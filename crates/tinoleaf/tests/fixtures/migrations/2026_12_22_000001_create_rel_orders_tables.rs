use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("rel_customers", |table| {
            table.id();
            table.string("name");
            table.string("branch").default("A");
            table.big_integer("parent_id").nullable();
            table.timestamp("deleted_at").nullable();
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("rel_shops", |table| {
            table.id();
            table.string("name");
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("rel_orders", |table| {
            table.id();
            table.string("code");
            table.big_integer("shop_id").nullable();
            table.big_integer("customer_id").nullable();
            table.big_integer("total").default(0);
            table.timestamps();
        })
        .await
}
