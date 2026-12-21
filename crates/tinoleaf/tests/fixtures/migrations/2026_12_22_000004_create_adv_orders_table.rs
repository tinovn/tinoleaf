use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("adv_orders", |table| {
            table.id();
            table.string("code");
            table.string("branch").default("HCM");
            table.big_integer("customer_id").nullable();
            table.string("status").default("new");
            table.big_integer("total").nullable();
            table.integer("items_count").nullable();
            table.boolean("is_priority").default(false);
            table.timestamp("placed_at");
            table.date("delivery_date").nullable();
            table.text("note").nullable();
            table.string("internal_secret").nullable();
            table.timestamp("deleted_at").nullable();
            table.timestamps();
        })
        .await
}
