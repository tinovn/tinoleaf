//! {{header}}

use laravel::console::{Console, command};
use laravel::model::create;

use crate::models::User;

/// {{doc}}
#[command("make:tinoleaf-user")]
pub async fn make_tinoleaf_user(console: &mut Console) -> laravel::Result<()> {
    let name = console.ask("{{ask_name}}").required(true).await?;
    // The panel's login trims the email it is given, so the stored one is trimmed too.
    let email = console
        .ask("{{ask_email}}")
        .required(true)
        .validate(|email: &String| {
            if email.trim().contains('@') {
                Ok(())
            } else {
                Err("{{bad_email}}")
            }
        })
        .await?;
    let email = email.trim().to_owned();
    let password = console
        .password("{{ask_password}}")
        .required(true)
        .validate(|password: &String| {
            if password.chars().count() >= 12 {
                Ok(())
            } else {
                Err("{{short_password}}")
            }
        })
        .await?;
    create!(User {
        name: &name,
        email: &email,
        password: &password,{{extra}}
    })
    .await?;
    console.success({{done}});
    Ok(())
}
