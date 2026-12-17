//! Step-up verification: the app asks a signed-in user for a code again before a sensitive action.

use laravel::auth::Authenticatable;
use laravel::rate_limit;

use super::TwoFactor;
use crate::http::auth::{auth_id_text, two_factor_counters, two_factor_limit};
use crate::request_context;

/// The answer of [`verify_totp`]. Only `Verified` means the user typed a right code.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TotpVerification {
    /// The code was right; its time step is now used, so it is refused from now on, at sign-in too.
    Verified,
    /// The code was wrong, malformed, not 6 digits (recovery codes are not taken here), or already used,
    /// here or at sign-in.
    Invalid,
    /// Too many codes were tried for this account or from this address in the last 5 minutes, here and at
    /// the panel's sign-in together: try again later.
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
/// limits as the second step of the panel's sign-in (5 codes per account and per IP address in 5 minutes),
/// a right code clearing the account's count. The secret never leaves Tinoleaf.
///
/// Call it while a panel handles a request (a custom action handler, a create, update or delete hook,
/// `before_reorder`): the limits belong to that panel and that request's address (see
/// [`RequestContext`](crate::RequestContext)). Anywhere else it returns an error rather than an answer.
/// The used time step is written in the caller's database transaction: when the action fails and rolls
/// back, the code was not used.
///
/// # Errors
///
/// Outside a panel request, when the database or the cache fails, or when the app's
/// [`TotpSecretCipher`](super::TotpSecretCipher) cannot decrypt the secret. An error never means the code
/// was right.
pub async fn verify_totp<U: Authenticatable>(user: &U, code: &str) -> laravel::Result<TotpVerification> {
    let Some(scope) = request_context::current_scope() else {
        return Err(laravel::Error::msg(
            "Tinoleaf: verify_totp works only while a panel handles a request, such as in a custom action handler.",
        ));
    };
    let user_id = auth_id_text(user)?;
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
    for counter in [&by_ip, &by_account] {
        if rate_limit::attempt(counter, two_factor_limit()).await?.is_err() {
            return Ok(TotpVerification::Locked);
        }
    }
    let accepted = match row.matching_step(scope.cipher.as_deref(), code).await? {
        Some(step) => row.use_step(step).await?,
        None => false,
    };
    if !accepted {
        return Ok(TotpVerification::Invalid);
    }
    rate_limit::clear(&by_account).await?;
    Ok(TotpVerification::Verified)
}
