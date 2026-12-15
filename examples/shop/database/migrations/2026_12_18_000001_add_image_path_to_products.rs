use laravel::db::Transaction;

/// Đường dẫn tệp ảnh sản phẩm trên disk riêng tư (trống khi chưa có ảnh).
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("products", |table| {
            table.string("image_path").nullable();
        })
        .await
}
