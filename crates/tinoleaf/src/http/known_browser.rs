//! Browsers an account has signed in from before ("device cookies", as OWASP calls them).
//!
//! The limits by account stop guessing, but they also let anyone who knows an email use its attempts up and keep
//! its owner out. A browser that has signed in to the account carries a cookie saying so, and is counted by
//! itself: strangers cannot spend its attempts, and it cannot spend theirs.
//!
//! The cookie signs no one in. It is sent only once a sign-in is complete, so its absence tells nothing about an
//! account, and like every cookie of the app it is encrypted: a browser can neither read it nor make one up.

use data_encoding::HEXLOWER;
use laravel::cookie::{Cookie, SameSite};
use laravel::http::Request;
use laravel::rate_limit::Limit;
use laravel::time::ToSpan;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

const DAYS: i64 = 180;
const MAX_ACCOUNTS: usize = 5;

/// Wrong passwords, and, counted apart, wrong codes, of one account in one browser it has signed in from.
pub(crate) fn limit() -> Limit {
    Limit::per(10, 15.minutes())
}

#[derive(Serialize, Deserialize)]
pub(crate) struct KnownBrowser {
    /// Random, so that two browsers of one person are counted apart.
    id: String,
    /// The last accounts signed in to, newest first.
    accounts: Vec<Account>,
}

#[derive(Serialize, Deserialize)]
struct Account {
    /// Hash of what [`login_rate_key`](super::auth::login_rate_key) gives.
    key: String,
    /// Unix seconds. Kept here too, because a copied cookie does not expire by itself.
    until: i64,
}

fn cookie_name(panel_id: &str) -> String {
    format!("tinoleaf_{panel_id}_known")
}

fn hash(account: &str) -> String {
    HEXLOWER.encode(&Sha256::digest(account.as_bytes())[..16])
}

fn now() -> i64 {
    laravel::now().timestamp().as_second()
}

impl KnownBrowser {
    /// What the browser's cookie says, without the accounts that have expired.
    fn read(panel_id: &str, request: &Request) -> Option<Self> {
        let mut browser: Self = serde_json::from_str(&request.cookie(&cookie_name(panel_id))?).ok()?;
        let now = now();
        browser.accounts.retain(|account| account.until > now);
        Some(browser)
    }

    /// The id to count `account` under, when this browser has signed in to it before.
    pub(crate) fn id_for(panel_id: &str, request: &Request, account: &str) -> Option<String> {
        let key = hash(account);
        Self::read(panel_id, request)
            .filter(|browser| browser.accounts.iter().any(|known| known.key == key))
            .map(|browser| browser.id)
    }

    /// The cookie to send once `account` has signed in.
    pub(crate) fn cookie(panel_id: &str, path: &str, request: &Request, account: &str) -> laravel::Result<Cookie> {
        let mut browser = match Self::read(panel_id, request) {
            Some(browser) => browser,
            None => Self {
                id: random_id()?,
                accounts: Vec::new(),
            },
        };
        let key = hash(account);
        browser.accounts.retain(|known| known.key != key);
        let until = now() + DAYS * 24 * 60 * 60;
        browser.accounts.insert(0, Account { key, until });
        browser.accounts.truncate(MAX_ACCOUNTS);
        // `Secure` follows the app's session cookie.
        Ok(Cookie::new(cookie_name(panel_id), serde_json::to_string(&browser)?)
            .path(path)
            .http_only(true)
            .same_site(SameSite::Lax)
            .max_age(DAYS.days()))
    }
}

fn random_id() -> laravel::Result<String> {
    let mut bytes = [0_u8; 16];
    getrandom::fill(&mut bytes).map_err(|error| laravel::Error::msg(format!("no random bytes: {error}")))?;
    Ok(HEXLOWER.encode(&bytes))
}
