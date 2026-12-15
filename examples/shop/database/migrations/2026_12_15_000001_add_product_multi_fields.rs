use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("products", |table| {
            table.json("options").default("[]");
            table.json("allergens").default("[]");
            table.json("channels").default("[]");
        })
        .await
}
