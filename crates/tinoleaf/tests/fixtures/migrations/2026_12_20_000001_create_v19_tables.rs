use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("v19_parents", |table| {
            table.id();
            table.string("name");
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("v19_items", |table| {
            table.id();
            table.big_integer("parent_id").nullable();
            table.string("name");
            table.string("code");
            table.string("country").nullable();
            table.string("city").nullable();
            table.json("tags").nullable();
            table.string("hidden_opt").nullable();
            table.string("locked_opt").nullable();
            table.boolean("show_hidden").default(false);
            table.boolean("locked").default(false);
            table.json("groups").nullable();
            table.text("link_url").nullable();
            table.big_integer("owner_id").nullable();
            table.timestamp("deleted_at").nullable();
            table.timestamps();
        })
        .await
}
