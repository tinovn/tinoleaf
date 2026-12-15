//! Fields the generator never puts in an input, a column or a search box: keys, timestamps,
//! credentials, what grants access, money the user holds and personal data. The name is split on `_` and
//! before capitals (`isAdmin`), and each word is compared, so `encrypted_password`, `is_superuser` and
//! `wallet_balance` stay out too; a few roots also match inside one word (`superadmin`, `apikey`).
//! The list errs on the side of leaving out: the generated file lists every field it left out, so that a
//! developer who is sure adds it by hand.

use super::Lang;

/// Why a field stays out of generated code.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Reason {
    SerdeSkip,
    SetByApp,
    Credential,
    GrantsAccess,
    Money,
    Personal,
}

impl Reason {
    pub(crate) fn text(self, lang: Lang) -> &'static str {
        match self {
            Reason::SerdeSkip => "#[serde(skip)]",
            Reason::SetByApp => lang.pick("app tự đặt", "set by the app"),
            Reason::Credential => lang.pick("thông tin đăng nhập hoặc bí mật", "credential or secret"),
            Reason::GrantsAccess => lang.pick("cấp quyền", "grants access"),
            Reason::Money => lang.pick("tiền hoặc điểm của người dùng", "money or credit the user holds"),
            Reason::Personal => lang.pick("dữ liệu cá nhân", "personal data"),
        }
    }
}

/// Words of a credential or secret: `password`, `api_token`, `otp_secret`, `private_key`, `pin_hash`.
const CREDENTIAL: &[&str] = &[
    "password",
    "passwd",
    "pwd",
    "pass",
    "passphrase",
    "pin",
    "otp",
    "totp",
    "mfa",
    "token",
    "secret",
    "key",
    "salt",
    "hash",
    "hashed",
    "encrypted",
    "credential",
    "credentials",
    "recovery",
    "factor",
    "2fa",
    "nonce",
    "signature",
];
/// Roots of a credential matched inside a word, for names written as one word: `apikey`, `authtoken`.
const CREDENTIAL_ROOTS: &[&str] = &[
    "passw",
    "passcode",
    "token",
    "secret",
    "apikey",
    "privkey",
    "privatekey",
    "twofactor",
];
/// Words of what grants access: `is_admin`, `role_id`, `permissions`, `email_verified_at`, `is_locked`,
/// and who owns a record (`owner_id`), which a `query(user)` often filters on.
const GRANTS: &[&str] = &[
    "owner",
    "owners",
    "admin",
    "administrator",
    "superuser",
    "super",
    "staff",
    "role",
    "roles",
    "permission",
    "permissions",
    "scope",
    "scopes",
    "ability",
    "abilities",
    "privilege",
    "privileges",
    "access",
    "verified",
    "locked",
    "banned",
    "blocked",
    "suspended",
    "disabled",
];
/// Roots of what grants access matched inside a word: `superadmin`, `isadmin`, `superuser`.
const GRANTS_ROOTS: &[&str] = &["admin", "superuser"];
/// Words of money or credit the user holds: `balance`, `credits_left`, `wallet_id`, `loyalty_points`.
const MONEY: &[&str] = &[
    "balance", "credit", "credits", "wallet", "points", "salary", "payout", "payouts",
];
/// Words of personal data: `ssn`, `national_id`, `passport_number`, `bank_account`.
const PERSONAL: &[&str] = &[
    "ssn", "national", "passport", "iban", "bank", "card", "cvv", "cvc", "cccd", "cmnd",
];

/// Why `name` stays out of generated code, or `None` when it may go in. `user_model` is true for the model
/// the panel signs in, where `is_active` decides who may sign in.
pub(crate) fn reason(name: &str, serde_skip: bool, key: bool, user_model: bool) -> Option<Reason> {
    let name = snake(name);
    if serde_skip {
        return Some(Reason::SerdeSkip);
    }
    if key || matches!(name.as_str(), "id" | "created_at" | "updated_at" | "deleted_at") {
        return Some(Reason::SetByApp);
    }
    let words: Vec<&str> = name.split('_').filter(|word| !word.is_empty()).collect();
    let has = |list: &[&str]| words.iter().any(|word| list.contains(word));
    let has_root = |roots: &[&str]| words.iter().any(|word| roots.iter().any(|root| word.contains(root)));
    if has(CREDENTIAL) || has_root(CREDENTIAL_ROOTS) {
        Some(Reason::Credential)
    } else if has(GRANTS) || has_root(GRANTS_ROOTS) || (user_model && has(&["active", "inactive", "enabled"])) {
        Some(Reason::GrantsAccess)
    } else if has(MONEY) {
        Some(Reason::Money)
    } else if has(PERSONAL) {
        Some(Reason::Personal)
    } else {
        None
    }
}

/// Whether `name` is a credential, secret, or sensitive personal identifier that must never be
/// searched through panel-wide global search (`⌘K`).
pub(crate) fn forbidden_in_global_search(name: &str) -> Option<Reason> {
    match reason(name, false, false, false) {
        Some(found @ (Reason::Credential | Reason::Personal)) => Some(found),
        _ => None,
    }
}

/// `isAdmin` → `is_admin`; a name already in snake case stays as it is, in lower case.
fn snake(name: &str) -> String {
    let mut out = String::with_capacity(name.len() + 4);
    let mut previous_lower = false;
    for c in name.chars() {
        if c.is_ascii_uppercase() && previous_lower {
            out.push('_');
        }
        previous_lower = c.is_ascii_lowercase() || c.is_ascii_digit();
        out.push(c.to_ascii_lowercase());
    }
    out
}

#[cfg(test)]
mod tests {
    use super::{Reason, reason};

    #[test]
    fn credentials_privileges_balances_and_personal_data_stay_out() {
        for name in [
            "id",
            "created_at",
            "updated_at",
            "deleted_at",
            "password",
            "password_hash",
            "passwd",
            "pwd",
            "pin",
            "pin_code",
            "otp",
            "otp_secret",
            "encrypted_password",
            "hashed_password",
            "remember_token",
            "api_token",
            "reset_token_expires_at",
            "client_secret",
            "api_key",
            "api_key_prefix",
            "private_key",
            "ssh_key",
            "access_key",
            "salt",
            "credentials",
            "recovery_codes",
            "two_factor_secret",
            "two_factor_confirmed_at",
            "is_admin",
            "Admin",
            "is_super_admin",
            "is_superuser",
            "is_staff",
            "access_level",
            "role",
            "roles",
            "role_id",
            "team_role",
            "permissions",
            "scopes",
            "abilities",
            "verified",
            "is_verified",
            "email_verified_at",
            "phone_verified_at",
            "is_locked",
            "locked_at",
            "is_banned",
            "banned_at",
            "is_blocked",
            "suspended_at",
            "is_disabled",
            "disabled_at",
            "balance",
            "wallet_balance",
            "balance_vnd",
            "credit",
            "credits_left",
            "loyalty_points",
            "salary",
            "ssn",
            "national_id",
            "passport_number",
            "bank_account",
            "card_number",
            "superadmin",
            "isAdmin",
            "apikey",
            "authtoken",
            "accessToken",
            "privatekey",
            "passcode",
            "twofactor",
            "owner_id",
            "is_owner",
            "cvv",
            "cvc",
        ] {
            assert!(reason(name, false, false, false).is_some(), "{name} should stay out");
        }
        assert_eq!(reason("notes", true, false, false), Some(Reason::SerdeSkip));
        assert_eq!(reason("code", false, true, false), Some(Reason::SetByApp));
        assert_eq!(reason("is_active", false, false, true), Some(Reason::GrantsAccess));
    }

    #[test]
    fn ordinary_fields_go_in() {
        for name in [
            "name",
            "email",
            "sku",
            "price",
            "compare_price",
            "is_active",
            "is_visible",
            "is_pinned",
            "published_at",
            "category_id",
            "user_id",
            "stock",
            "isVisible",
            "categoryId",
            "description",
            "phone",
            "tier",
            "tax_rate",
            "root_id",
            "is_approved",
        ] {
            assert_eq!(reason(name, false, false, false), None, "{name} should go in");
        }
    }
}
