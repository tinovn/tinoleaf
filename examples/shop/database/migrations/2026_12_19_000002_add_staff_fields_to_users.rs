use laravel::db::Transaction;

/// Vai trò nhân viên (`owner` chủ cửa hàng, `manager` quản lý, `kitchen` bếp và kho) và khoá tài khoản.
pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("users", |table| {
            table.string("role").default("manager");
            table.timestamp("locked_at").nullable();
            table.text("lock_reason").nullable();
        })
        .await
}
