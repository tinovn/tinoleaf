mod catalog;
mod customers;
mod orders;

use laravel::db::seeder;
use laravel::model::create;

use crate::models::User;

pub use catalog::catalog;
pub use customers::customers;
pub use orders::orders;

#[seeder(default, without_events)]
pub async fn database() -> laravel::Result<()> {
    // User::factory().count(10).create().await?;

    create!(User::factory() {
        name: "Test User",
        email: "test@example.com",
    })
    .await?;

    catalog().await?;
    customers().await?;
    orders().await?;

    Ok(())
}
