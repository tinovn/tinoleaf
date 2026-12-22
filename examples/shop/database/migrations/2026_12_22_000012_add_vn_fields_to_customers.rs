use laravel::db::Transaction;

/// Bổ sung mã số thuế và số căn cước 12 số (tuỳ chọn) cho khách hàng.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("customers", |table| {
            table.string("tax_code").nullable();
            table.string("id_card").nullable();
        })
        .await
}
