use laravel::db::Transaction;

/// Khuyến mãi sản phẩm (`on_sale`, `sale_price`) và thuộc tính kỹ thuật JSON (`specs`).
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("products", |table| {
            table.boolean("on_sale").default(false);
            table.big_integer("sale_price").nullable();
            table.json("specs").nullable();
        })
        .await
}
