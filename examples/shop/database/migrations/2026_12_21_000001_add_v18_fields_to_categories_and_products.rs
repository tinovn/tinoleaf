use laravel::db::Transaction;

/// Thứ tự hiển thị cho danh mục và sản phẩm, cùng nhóm lựa chọn JSON (`option_groups`)
/// và lý do tạm ẩn sản phẩm (`hidden_reason`).
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("categories", |table| {
            table.integer("position").default(0);
        })
        .await?;
    tx.schema()
        .alter("products", |table| {
            table.json("option_groups").nullable();
            table.text("hidden_reason").nullable();
            table.integer("position").default(0);
        })
        .await
}
