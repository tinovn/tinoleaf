use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("users", |table| {
            table.id();
            table.string("name");
            table.string("email").unique();
            table.timestamp("email_verified_at").nullable();
            table.string("password");
            // Shop: who may use the admin panel (src/policies/admin.rs).
            table.boolean("is_admin").default(false);
            table.remember_token();
            table.timestamps();
        })
        .await
}
