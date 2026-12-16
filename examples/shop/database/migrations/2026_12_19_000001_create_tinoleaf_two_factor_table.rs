use laravel::db::Transaction;

/// Xác thực hai bước của trang hồ sơ: khoá bí mật đã mã hoá và mã khôi phục đã băm.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tinoleaf::two_factor::create_table(tx).await
}
