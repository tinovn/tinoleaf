use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("bundles", |table| {
            table.id();
            table.string("name");
            table.json("category_ids").default("[]");
            table.timestamps();
        })
        .await
}
