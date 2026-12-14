//! {{header}}

use laravel::console::{Console, command};
use laravel::model::create;

use crate::models::User;

/// {{doc}}
#[command("make:tinoleaf-user")]
pub async fn make_tinoleaf_user(console: &mut Console) -> laravel::Result<()> {
    let name = console.ask("{{ask_name}}").required(true).await?;
    let email = console.ask("{{ask_email}}").required(true).await?;
    let password = console.password("{{ask_password}}").required(true).await?;
    create!(User {
        name: &name,
        email: &email,
        password: &password,{{extra}}
    })
    .await?;
    console.success({{done}});
    Ok(())
}
