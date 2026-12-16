use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("v18_groups", |table| {
            table.id();
            table.string("name");
            table.integer("position").default(0);
            table.boolean("locked").default(false);
            table.big_integer("owner_id").nullable();
            table.timestamp("deleted_at").nullable();
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("v18_entries", |table| {
            table.id();
            table.big_integer("group_id");
            table.string("name");
            table.string("kind").default("question");
            table.string("question_type").nullable();
            table.string("options_hint").nullable();
            table.text("reason").nullable();
            table.string("extra_note").nullable();
            table.json("items").nullable();
            table.integer("position").default(0);
            table.boolean("locked").default(false);
            table.big_integer("owner_id").nullable();
            table.timestamp("deleted_at").nullable();
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("v18_badges", |table| {
            table.id();
            table.string("name");
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("v18_badge_v18_group", |table| {
            table.big_integer("v18_badge_id");
            table.big_integer("v18_group_id");
            table.unique(["v18_badge_id", "v18_group_id"]);
        })
        .await
}
