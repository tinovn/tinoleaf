use laravel::db::Transaction;

/// Bảng lưu lối tắt lọc bảng cá nhân và chia sẻ nhóm của các panel Tinoleaf.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tinoleaf::saved_views::create_table(tx).await
}
