use laravel::db::Transaction;

/// Soft deletes: cakes go to the trash; a slice keeps its cake from being deleted for good.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("cakes", |table| {
            table.id();
            table.string("name");
            table.big_integer("owner_id").nullable();
            table.soft_deletes();
            table.timestamps();
        })
        .await?;
    tx.schema()
        .create("slices", |table| {
            table.id();
            table.foreign_id("cake_id").references("cakes");
            table.string("label");
            table.timestamps();
        })
        .await
}
