use laravel::db::Transaction;

/// Nhân viên bếp và kho: vào panel `/warehouse`, không vào `/admin`.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("users", |table| {
            table.boolean("is_warehouse").default(false);
        })
        .await
}
