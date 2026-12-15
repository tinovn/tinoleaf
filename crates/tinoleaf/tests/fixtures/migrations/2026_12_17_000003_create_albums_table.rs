use laravel::db::Transaction;

/// Files: an album keeps a cover image and a list of scanned documents.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("albums", |table| {
            table.id();
            table.string("title");
            table.string("cover").nullable();
            table.json("scans").default("[]");
            table.big_integer("owner_id");
            table.timestamps();
        })
        .await
}
