//! `tinoleaf:reset-2fa <email or id> [--table=users]`: turns two-step sign-in off for a user who lost both
//! the phone and the recovery codes. Only someone with a shell on the server can run it.

use laravel::console::{Console, command};
use laravel::db::{self, col};

use super::Lang;
use crate::two_factor::TwoFactor;

/// Turn two-step sign-in off for one user.
#[command("tinoleaf:reset-2fa")]
pub async fn reset_two_factor(
    /// The user's email, or their id.
    user: String,
    /// The users table, to find an email in.
    #[arg(long, default_value = "users")]
    table: String,
    /// Language of the messages.
    #[arg(long, value_enum, default_value_t = Lang::Vi)]
    lang: Lang,
    console: &mut Console,
) -> laravel::Result<u8> {
    let user = user.trim();
    let id = if user.contains('@') {
        if table.is_empty()
            || !table
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'.')
        {
            console.error(lang.pick(
                "--table chỉ gồm chữ, số, `_` và `.`.",
                "--table may only hold letters, digits, `_` and `.`.",
            ));
            return Ok(1);
        }
        match user_id(&table, user).await? {
            Some(id) => id,
            None => {
                console.error(match lang {
                    Lang::Vi => format!("Không có tài khoản {user} trong bảng {table}."),
                    Lang::En => format!("No account {user} in the {table} table."),
                });
                return Ok(1);
            }
        }
    } else {
        user.to_owned()
    };
    let removed = TwoFactor::remove(&id).await?;
    console.info(match (lang, removed) {
        (Lang::Vi, 0) => format!("Tài khoản {user} chưa bật xác thực hai bước."),
        (Lang::En, 0) => format!("Two-step sign-in was not on for {user}."),
        (Lang::Vi, _) => format!("Đã tắt xác thực hai bước của {user}. Lần đăng nhập sau chỉ cần mật khẩu."),
        (Lang::En, _) => format!("Turned two-step sign-in off for {user}. The next sign-in needs only the password."),
    });
    Ok(0)
}

/// The id of the user with `email`, as text, whatever the id column's type.
async fn user_id(table: &str, email: &str) -> laravel::Result<Option<String>> {
    let query = db::table(table)
        .select(["id"])
        .filter(col("email").eq(email.to_owned()));
    if let Ok(id) = query.first::<i64>().await {
        return Ok(id.map(|id| id.to_string()));
    }
    if let Ok(id) = query.first::<laravel::str::Uuid>().await {
        return Ok(id.map(|id| id.to_string()));
    }
    query.first::<String>().await
}
