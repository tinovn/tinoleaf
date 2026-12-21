use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("cell_items", |table| {
            table.id();
            table.big_integer("category_id").default(1);
            table.string("name");
            table.string("branch").default("hn");
            table.big_integer("price").default(0);
            table.integer("stock").default(0);
            table.string("status").default("new");
            table.boolean("on_sale").default(false);
            table.string("promo_note").nullable();
            table.json("items").nullable();
            table.string("api_token").nullable();
            table.big_integer("owner_id").nullable();
            table.timestamp("deleted_at").nullable();
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("cell_tags", |table| {
            table.id();
            table.string("name");
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("cell_item_cell_tag", |table| {
            table.big_integer("cell_item_id");
            table.big_integer("cell_tag_id");
            table.unique(["cell_item_id", "cell_tag_id"]);
        })
        .await
}
