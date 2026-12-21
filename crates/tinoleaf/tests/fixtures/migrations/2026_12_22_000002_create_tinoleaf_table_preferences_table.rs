use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tinoleaf::table_preferences::create_table(tx).await
}
