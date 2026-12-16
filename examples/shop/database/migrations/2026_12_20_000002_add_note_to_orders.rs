use laravel::db::Transaction;

/// Ghi chú giao hàng / ghi chữ lên bánh của đơn hàng.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("orders", |table| {
            table.text("note").nullable();
        })
        .await
}
