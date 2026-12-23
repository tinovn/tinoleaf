//! Step-up verification: the app asks a signed-in user for a code again before a sensitive action.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, PoisonError};

use laravel::auth::Authenticatable;
use laravel::config::cache::StoreConfig;
use laravel::rate_limit;

use super::TwoFactor;
use crate::http::auth::{auth_id_text, login_ip_limit, two_factor_counters, two_factor_limit};
use crate::request_context::{self, UsedStep};

/// The answer of [`verify_totp`]. Only `Verified` means the user typed a right code.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[non_exhaustive]
pub enum TotpVerification {
    /// The code was right; its time step is now used, so it is refused from now on, at sign-in too.
    Verified,
    /// The code was wrong, malformed, not 6 digits (recovery codes are not taken here), or already used,
    /// here or at sign-in.
    Invalid,
    /// Too many codes were tried for this account or from this address lately, here and at the panel's sign-in
    /// together: try again later.
    Locked,
    /// The user has not turned two-step sign-in on.
    NotEnrolled,
}

/// Checks a 6-digit code from the user's authenticator app again, for app code that guards a sensitive
/// action (a payout, a refund) behind a fresh code:
///
/// ```ignore
/// .handle(|ctx: ActionContext<User>, payout: Payout, input: ApproveInput| async move {
///     if tinoleaf::two_factor::verify_totp(&*ctx.user, &input.code).await? != TotpVerification::Verified {
///         laravel::validation::invalid!(code => "Mã xác thực không đúng.");
///     }
///     // ...
/// })
/// ```
///
/// It shares the panel sign-in's state, so the two cannot be played against each other: a time step used
/// here is refused at sign-in and the other way round, and every code tried here counts against the same
/// limits as the second step of the panel's sign-in (5 codes per account in 5 minutes, and
/// [`login_ip_limit`](crate::Panel::login_ip_limit) per IP address in 15), a right code clearing the account's
/// count. The secret never leaves Tinoleaf.
///
/// Call it while a panel handles a request (a custom action handler, a create, update or delete hook,
/// `before_reorder`), for the user signed in to that request: the limits belong to that panel and that
/// request's address (see [`RequestContext`](crate::RequestContext)). Anywhere else, or for another
/// account, it returns an error rather than an answer.
///
/// Custom actions and write hooks run in a database transaction (unless the resource sets
/// [`TRANSACTIONAL`](crate::Resource::TRANSACTIONAL) to `false`), which a failing handler rolls back:
/// - The count of codes tried lives in the app's cache. With the `database` cache store it would roll back
///   with the transaction, so inside a transaction that store is refused with an error; use `redis` (or
///   `memory` for a single process).
/// - The time step a right code used is marked used again as soon as the panel's request ends, so the code
///   stays used even when the transaction rolled back.
///
/// # Errors
///
/// Outside a panel request, for a user other than the request's signed-in user, inside a database transaction with the `database` cache store, when the
/// database or the cache fails, or when the app's [`TotpSecretCipher`](super::TotpSecretCipher) cannot
/// decrypt the secret. An error never means the code was right.
pub async fn verify_totp<U: Authenticatable>(user: &U, code: &str) -> laravel::Result<TotpVerification> {
    let Some(scope) = request_context::current_scope() else {
        return Err(laravel::Error::msg(
            "Tinoleaf: verify_totp works only while a panel handles a request, such as in a custom action handler.",
        ));
    };
    let user_id = auth_id_text(user)?;
    if user_id != scope.request.user_id {
        return Err(laravel::Error::msg(
            "Tinoleaf: verify_totp checks only the signed-in user of the panel request, not another account.",
        ));
    }
    if database_cache() && in_transaction().await? {
        return Err(laravel::Error::msg(
            "Tinoleaf: verify_totp cannot count codes in the database cache store inside a transaction (a rollback would take the count back); set CACHE_STORE to redis, or memory for a single process.",
        ));
    }
    let Some(row) = TwoFactor::enabled(&user_id).await? else {
        return Ok(TotpVerification::NotEnrolled);
    };
    let code = code.trim();
    if code.is_empty() {
        return Ok(TotpVerification::Invalid);
    }
    // Taken before the code is checked, as at sign-in, so parallel requests cannot all pass a read-only
    // check before a failure is counted.
    let (by_ip, by_account) = two_factor_counters(&scope.request.panel_id, &user_id, scope.request.ip);
    for (counter, limit) in [
        (&by_ip, login_ip_limit(scope.login_ip_limit)),
        (&by_account, two_factor_limit()),
    ] {
        if rate_limit::attempt(counter, limit).await?.is_err() {
            return Ok(TotpVerification::Locked);
        }
    }
    let Some(step) = row.matching_step(scope.cipher.as_deref(), code).await? else {
        return Ok(TotpVerification::Invalid);
    };
    if !row.use_step(step).await? {
        return Ok(TotpVerification::Invalid);
    }
    scope
        .used_steps
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
        .push(UsedStep { user_id, step });
    rate_limit::clear(&by_account).await?;
    Ok(TotpVerification::Verified)
}

/// Whether the default cache store keeps its values in the database.
fn database_cache() -> bool {
    let config = laravel::config();
    matches!(
        config.cache.stores.get(&config.cache.default),
        Some(StoreConfig::Database(_))
    )
}

/// Whether the current task runs inside a database transaction: `after_commit` runs its work at once
/// outside one, and holds it until the commit inside one.
async fn in_transaction() -> laravel::Result<bool> {
    let ran = Arc::new(AtomicBool::new(false));
    let flag = Arc::clone(&ran);
    laravel::db::after_commit(move || async move {
        flag.store(true, Ordering::Relaxed);
        Ok(())
    })
    .await?;
    Ok(!ran.load(Ordering::Relaxed))
}
