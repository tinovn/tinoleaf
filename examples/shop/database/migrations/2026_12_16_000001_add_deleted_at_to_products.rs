use laravel::db::Transaction;

/// Sản phẩm xoá vào thùng rác (`deleted_at`), khôi phục được.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("products", |table| {
            table.soft_deletes();
        })
        .await
}
