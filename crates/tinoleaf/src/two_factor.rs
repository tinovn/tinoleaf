//! Two-step sign-in (TOTP, RFC 6238) for panels whose [`Profile`](crate::Profile) turns it on: one row per
//! user in [`TABLE`], the secret encrypted with the app key (or the app's [`TotpSecretCipher`]), recovery
//! codes kept only as hashes. [`verify_totp`] asks a signed-in user for a code again before a sensitive action.

mod step_up;

use std::fmt::Write as _;
use std::future::Future;
use std::pin::Pin;

use data_encoding::BASE32_NOPAD;
use hmac::{Hmac, KeyInit, Mac};
use laravel::db::Transaction;
use laravel::hash::{self, Password, PasswordHash};
use laravel::model::{create, model};
use laravel::time::Timestamp;
use qrcodegen::{QrCode, QrCodeEcc};
use sha1::Sha1;
use subtle::ConstantTimeEq;

pub use step_up::{TotpVerification, verify_totp};

/// The table [`create_table`] makes.
pub const TABLE: &str = "tinoleaf_two_factor";

/// Encrypts the TOTP secrets kept in [`TABLE`] with the app's own key or key service instead of `APP_KEY`.
/// Register it once for the whole app with
/// [`TinoleafServiceProvider::totp_cipher`](crate::TinoleafServiceProvider::totp_cipher); without one, the
/// secrets are encrypted with `APP_KEY` as before.
///
/// Tinoleaf calls `encrypt` when a user sets up two-step sign-in, before anything is stored, and `decrypt`
/// each time it checks a code (sign-in, confirming the setup, [`verify_totp`]). An error from either one
/// fails that request: nothing is stored, no code is accepted, and Tinoleaf never falls back to `APP_KEY`
/// or to the plain secret. `user_id` is the user's auth id as text, to bind the stored value to its user
/// (as associated data, say).
///
/// ```ignore
/// struct VaultCipher;
///
/// impl TotpSecretCipher for VaultCipher {
///     fn encrypt<'a>(&'a self, user_id: &'a str, secret: &'a str) -> CipherFuture<'a> {
///         Box::pin(async move { vault::seal("totp", user_id, secret).await })
///     }
///     fn decrypt<'a>(&'a self, user_id: &'a str, stored: &'a str) -> CipherFuture<'a> {
///         Box::pin(async move { vault::open("totp", user_id, stored).await })
///     }
/// }
/// ```
pub trait TotpSecretCipher: Send + Sync + 'static {
    /// The text to store for the base32 `secret` of the user `user_id`.
    fn encrypt<'a>(&'a self, user_id: &'a str, secret: &'a str) -> CipherFuture<'a>;
    /// The base32 secret back from the text `encrypt` stored for the user `user_id`.
    fn decrypt<'a>(&'a self, user_id: &'a str, stored: &'a str) -> CipherFuture<'a>;
}

/// What the methods of [`TotpSecretCipher`] return: `Box::pin(async move { .. })`.
pub type CipherFuture<'a> = Pin<Box<dyn Future<Output = laravel::Result<String>> + Send + 'a>>;

/// The stored form of `secret`: the app's cipher when it has one, else `APP_KEY`. A cipher that hands back
/// the secret itself (or nothing) is refused, so a mistake in it cannot store the secret in plain text.
async fn seal(cipher: Option<&dyn TotpSecretCipher>, user_id: &str, secret: &str) -> laravel::Result<String> {
    let Some(cipher) = cipher else {
        return laravel::crypt::encrypt_string(secret);
    };
    let stored = cipher.encrypt(user_id, secret).await?;
    if stored.is_empty() || stored.contains(secret) {
        return Err(laravel::Error::msg(
            "Tinoleaf: the TOTP secret cipher returned the secret unencrypted; nothing was stored.",
        ));
    }
    Ok(stored)
}

/// The base32 secret from its stored form, through the same cipher as [`seal`]. Anything but a secret of at
/// least 128 bits (Tinoleaf makes 160) is an error: an empty or short key would make every code guessable.
async fn open(cipher: Option<&dyn TotpSecretCipher>, user_id: &str, stored: &str) -> laravel::Result<String> {
    let secret = match cipher {
        Some(cipher) => cipher.decrypt(user_id, stored).await?,
        None => laravel::crypt::decrypt_string(stored)?,
    };
    match BASE32_NOPAD.decode(secret.as_bytes()) {
        Ok(key) if key.len() >= 16 => Ok(secret),
        _ => Err(laravel::Error::msg(
            "Tinoleaf: the stored TOTP secret did not decrypt to a base32 secret of at least 128 bits.",
        )),
    }
}

/// Seconds per code.
const PERIOD: i64 = 30;
/// Recovery codes made at once.
pub(crate) const RECOVERY_CODES: usize = 8;
/// Crockford base32 upper case: no I, L, O, U.
const RECOVERY_ALPHABET: &[u8; 32] = b"0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/// Creates the two-step sign-in table; call it from a migration of the app.
pub async fn create_table(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create(TABLE, |table| {
            table.id();
            table.string("user_id").unique();
            table.text("secret");
            table.text("recovery_codes").nullable();
            table.big_integer("last_step");
            table.timestamp("confirmed_at").nullable();
            table.timestamps();
        })
        .await
}

#[model(table = "tinoleaf_two_factor")]
pub(crate) struct TwoFactor {
    pub id: u64,
    pub user_id: String,
    /// Base32 secret, encrypted with the app key.
    pub secret: String,
    /// JSON array of password hashes, one per unused recovery code.
    pub recovery_codes: Option<String>,
    /// Time step of the last code accepted (0 before the first): a code is never accepted twice.
    pub last_step: i64,
    /// Set once the user typed a first code: two-step sign-in is on only then.
    pub confirmed_at: Option<Timestamp>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,
}

impl TwoFactor {
    /// The user's row, confirmed or not.
    pub(crate) async fn of(user_id: &str) -> laravel::Result<Option<Self>> {
        Self::query().filter(Self::user_id.eq(user_id)).first().await
    }

    /// The user's row when two-step sign-in is on.
    pub(crate) async fn enabled(user_id: &str) -> laravel::Result<Option<Self>> {
        Ok(Self::of(user_id).await?.filter(|row| row.confirmed_at.is_some()))
    }

    /// A new unconfirmed secret for the user, replacing an unconfirmed one. Returns the base32 secret.
    pub(crate) async fn start(user_id: &str, cipher: Option<&dyn TotpSecretCipher>) -> laravel::Result<String> {
        let secret = new_secret()?;
        let encrypted = seal(cipher, user_id, &secret).await?;
        Self::query().filter(Self::user_id.eq(user_id)).delete().await?;
        create!(TwoFactor {
            user_id: user_id.to_owned(),
            secret: encrypted,
            recovery_codes: None,
            last_step: 0,
            confirmed_at: None,
        })
        .await?;
        Ok(secret)
    }

    /// The time step `code` matches (now, or one step either side), when it is later than the last
    /// step used. The secret is decrypted with `cipher` (the app's, or `APP_KEY` without one); a failure
    /// to decrypt is an error, never a wrong code.
    pub(crate) async fn matching_step(
        &self,
        cipher: Option<&dyn TotpSecretCipher>,
        code: &str,
    ) -> laravel::Result<Option<i64>> {
        let secret = open(cipher, &self.user_id, &self.secret).await?;
        Ok(matching_step(&secret, code, now_step(), Some(self.last_step)))
    }

    /// Takes `step` as used, and turns two-step sign-in on if it was not yet. False when another request took
    /// this step or a later one first: the update only matches while `last_step` is lower, so two requests
    /// with one code cannot both pass.
    pub(crate) async fn use_step(&self, step: i64) -> laravel::Result<bool> {
        let confirmed = self.confirmed_at.unwrap_or_else(Timestamp::now);
        let taken = Self::query()
            .filter(Self::id.eq(self.id))
            .filter(Self::last_step.lt(step))
            .update()
            .last_step(step)
            .confirmed_at(Some(confirmed))
            .await?;
        Ok(taken == 1)
    }

    /// Marks `step` used for the user again unless a later one already is: after a step-up whose
    /// transaction rolled back. Changes nothing when the first mark was kept.
    pub(crate) async fn keep_step_used(user_id: &str, step: i64) -> laravel::Result<u64> {
        Self::query()
            .filter(Self::user_id.eq(user_id))
            .filter(Self::last_step.lt(step))
            .update()
            .last_step(step)
            .await
    }

    /// Replaces the recovery codes with new ones and returns them, to be shown once.
    pub(crate) async fn new_recovery_codes(&self) -> laravel::Result<Vec<String>> {
        let codes = (0..RECOVERY_CODES)
            .map(|_| recovery_code())
            .collect::<laravel::Result<Vec<_>>>()?;
        let mut hashes = Vec::with_capacity(codes.len());
        for code in &codes {
            hashes.push(hash::make(&Password::from(code.as_str())).await?.as_str().to_owned());
        }
        Self::query()
            .filter(Self::id.eq(self.id))
            .update()
            .recovery_codes(Some(serde_json::to_string(&hashes)?))
            .await?;
        Ok(codes)
    }

    /// How many recovery codes are still unused.
    pub(crate) fn recovery_codes_left(&self) -> laravel::Result<u32> {
        let hashes: Vec<String> = match &self.recovery_codes {
            Some(json) => serde_json::from_str(json)?,
            None => return Ok(0),
        };
        Ok(u32::try_from(hashes.len()).unwrap_or(u32::MAX))
    }

    /// Uses one recovery code: true, and the code is gone, when it was one of the unused codes.
    pub(crate) async fn use_recovery_code(&self, code: &str) -> laravel::Result<bool> {
        let typed = normalize_recovery_code(code);
        let hashes: Vec<String> = match &self.recovery_codes {
            Some(json) => serde_json::from_str(json)?,
            None => return Ok(false),
        };
        let mut found = None;
        for (index, stored) in hashes.iter().enumerate() {
            if hash::check(&Password::from(typed.as_str()), &PasswordHash::from(stored.as_str())).await {
                found = Some(index);
                break;
            }
        }
        let Some(index) = found else { return Ok(false) };
        let mut left = hashes;
        left.remove(index);
        // Only while the list is the one read: two requests with one code cannot both use it.
        let taken = Self::query()
            .filter(Self::id.eq(self.id))
            .filter(Self::recovery_codes.eq(self.recovery_codes.clone()))
            .update()
            .recovery_codes(Some(serde_json::to_string(&left)?))
            .await?;
        Ok(taken == 1)
    }

    /// Turns two-step sign-in off for the user.
    pub(crate) async fn remove(user_id: &str) -> laravel::Result<u64> {
        Self::query().filter(Self::user_id.eq(user_id)).delete().await
    }
}

fn random_bytes<const N: usize>() -> laravel::Result<[u8; N]> {
    let mut bytes = [0u8; N];
    getrandom::fill(&mut bytes).map_err(|error| laravel::Error::msg(format!("no random bytes: {error}")))?;
    Ok(bytes)
}

/// 20 random bytes in base32 (160 bits, as RFC 4226 recommends).
fn new_secret() -> laravel::Result<String> {
    Ok(BASE32_NOPAD.encode(&random_bytes::<20>()?))
}

/// `XXXXX-XXXXX` from [`RECOVERY_ALPHABET`]: 50 random bits.
fn recovery_code() -> laravel::Result<String> {
    let bytes = random_bytes::<10>()?;
    let mut code = String::with_capacity(11);
    for (index, byte) in bytes.iter().enumerate() {
        if index == 5 {
            code.push('-');
        }
        // 256 is a multiple of 32: masking keeps every letter equally likely.
        code.push(RECOVERY_ALPHABET[usize::from(byte & 31)] as char);
    }
    Ok(code)
}

/// A typed recovery code as stored: upper case, without spaces, with its dash.
pub(crate) fn normalize_recovery_code(code: &str) -> String {
    let plain: String = code
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_uppercase())
        .collect();
    if plain.len() == 10 {
        format!("{}-{}", &plain[..5], &plain[5..])
    } else {
        plain
    }
}

/// Whether `code` looks like a recovery code rather than a 6-digit one.
pub(crate) fn is_recovery_code(code: &str) -> bool {
    code.chars().filter(char::is_ascii_alphanumeric).count() == 10
}

pub(crate) fn now_step() -> i64 {
    Timestamp::now().as_second().div_euclid(PERIOD)
}

/// The 6-digit code of `secret` (base32) at time step `step` (RFC 4226 with the RFC 6238 counter).
pub(crate) fn code_at(secret: &str, step: i64) -> Option<String> {
    let key = BASE32_NOPAD.decode(secret.as_bytes()).ok()?;
    let mut mac = Hmac::<Sha1>::new_from_slice(&key).ok()?;
    mac.update(&u64::try_from(step).ok()?.to_be_bytes());
    let digest = mac.finalize().into_bytes();
    let offset = usize::from(digest[digest.len() - 1] & 0x0f);
    let value = u32::from_be_bytes([
        digest[offset] & 0x7f,
        digest[offset + 1],
        digest[offset + 2],
        digest[offset + 3],
    ]);
    Some(format!("{:06}", value % 1_000_000))
}

/// The step in `now - 1 ..= now + 1` whose code is `code`, when it is later than `last`.
pub(crate) fn matching_step(secret: &str, code: &str, now: i64, last: Option<i64>) -> Option<i64> {
    let typed: String = code.chars().filter(|c| !c.is_whitespace()).collect();
    if typed.len() != 6 || !typed.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    (now - 1..=now + 1).find(|step| {
        last.is_none_or(|last| *step > last)
            && code_at(secret, *step).is_some_and(|expected| bool::from(expected.as_bytes().ct_eq(typed.as_bytes())))
    })
}

/// The secret in groups of four, for typing into the app by hand.
pub(crate) fn grouped(secret: &str) -> String {
    secret
        .as_bytes()
        .chunks(4)
        .map(|chunk| String::from_utf8_lossy(chunk))
        .collect::<Vec<_>>()
        .join(" ")
}

/// `otpauth://totp/Issuer:email?secret=…&issuer=Issuer`, the URI authenticator apps read from the QR code.
pub(crate) fn otpauth_uri(issuer: &str, account: &str, secret: &str) -> String {
    let issuer = percent(issuer);
    format!(
        "otpauth://totp/{issuer}:{}?secret={secret}&issuer={issuer}&algorithm=SHA1&digits=6&period={PERIOD}",
        percent(account)
    )
}

fn percent(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for byte in text.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'.' | b'_' | b'~' | b'@') {
            out.push(byte as char);
        } else {
            let _ = write!(out, "%{byte:02X}");
        }
    }
    out
}

/// The QR code of `text` as an SVG `data:` URL, drawn here so no script or image comes from elsewhere.
pub(crate) fn qr_svg_data_url(text: &str) -> laravel::Result<String> {
    let qr = QrCode::encode_text(text, QrCodeEcc::Medium)
        .map_err(|error| laravel::Error::msg(format!("QR code: {error:?}")))?;
    let border = 4;
    let size = qr.size() + border * 2;
    let mut path = String::new();
    for y in 0..qr.size() {
        for x in 0..qr.size() {
            if qr.get_module(x, y) {
                let _ = write!(path, "M{},{}h1v1h-1z", x + border, y + border);
            }
        }
    }
    let svg = format!(
        "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 {size} {size}\" shape-rendering=\"crispEdges\">\
         <rect width=\"100%\" height=\"100%\" fill=\"#ffffff\"/><path d=\"{path}\" fill=\"#000000\"/></svg>"
    );
    Ok(format!(
        "data:image/svg+xml;base64,{}",
        data_encoding::BASE64.encode(svg.as_bytes())
    ))
}

#[cfg(test)]
mod tests;
