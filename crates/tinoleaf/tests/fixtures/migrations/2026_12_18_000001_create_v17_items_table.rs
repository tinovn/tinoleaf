use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("v17_items", |table| {
            table.id();
            table.string("name");
            table.string("status").default("active");
            table.text("note").nullable();
            table.boolean("on_sale").default(false);
            table.big_integer("sale_price").nullable();
            table.string("promo_code").nullable();
            table.json("specs").nullable();
            table.text("raw_json").nullable();
            table.text("required_json").nullable();
            table.boolean("locked_flag").default(false);
            table.big_integer("owner_id").nullable();
            table.timestamp("deleted_at").nullable();
            table.timestamps();
        })
        .await
}
