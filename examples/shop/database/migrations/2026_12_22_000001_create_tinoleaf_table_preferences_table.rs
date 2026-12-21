use laravel::db::Transaction;

/// Bảng lưu tuỳ chỉnh cột và mật độ dòng theo người dùng của các panel Tinoleaf.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tinoleaf::table_preferences::create_table(tx).await
}
