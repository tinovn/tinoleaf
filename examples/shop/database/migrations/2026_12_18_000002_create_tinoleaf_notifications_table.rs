use laravel::db::Transaction;

/// Bảng hộp thư thông báo của các panel Tinoleaf.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tinoleaf::notifications::create_table(tx).await
}
