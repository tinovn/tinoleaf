use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("tags", |table| {
            table.id();
            table.string("name").unique();
            table.timestamps();
        })
        .await?;
    // Bảng nối sản phẩm ↔ nhãn: xoá hẳn một bên thì dòng nối đi theo.
    tx.schema()
        .create("product_tag", |table| {
            table.foreign_id("product_id").constrained().cascade_on_delete();
            table.foreign_id("tag_id").constrained().cascade_on_delete();
            table.unique(["product_id", "tag_id"]);
        })
        .await
}
