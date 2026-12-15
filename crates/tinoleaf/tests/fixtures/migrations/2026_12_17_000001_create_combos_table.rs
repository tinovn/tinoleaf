use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("combos", |table| {
            table.id();
            table.string("name");
            table.timestamps();
        })
        .await?;
    tx.schema()
        .create("category_combo", |table| {
            table.big_integer("category_id");
            table.big_integer("combo_id");
            table.unique(["category_id", "combo_id"]);
        })
        .await
}
