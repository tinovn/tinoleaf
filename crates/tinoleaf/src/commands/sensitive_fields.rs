//! Fields the generator never puts in an input, a column or a search box: keys, timestamps,
//! credentials, roles and balances. The generated file lists the ones it left out, so that a developer
//! who is sure adds them by hand.

/// Why `name` stays out of generated code, or `None` when it may go in.
pub(crate) fn reason(name: &str, serde_skip: bool) -> Option<&'static str> {
    let name = name.to_ascii_lowercase();
    let name = name.as_str();
    if serde_skip {
        return Some("#[serde(skip)]");
    }
    if matches!(name, "id" | "created_at" | "updated_at" | "deleted_at") {
        return Some("set by the app");
    }
    let credential = name.starts_with("password")
        || name.contains("token")
        || name.contains("secret")
        || name.starts_with("api_key")
        || name.ends_with("_hash")
        || name.starts_with("two_factor_");
    if credential {
        return Some("credential");
    }
    let privilege = matches!(name, "is_admin" | "admin" | "permissions")
        || name.starts_with("role")
        || name.ends_with("_role")
        || name.ends_with("_verified_at");
    if privilege {
        return Some("grants access");
    }
    if name == "balance" || name.starts_with("credit") {
        return Some("money the user holds");
    }
    None
}

#[cfg(test)]
mod tests {
    use super::reason;

    #[test]
    fn credentials_privileges_and_balances_stay_out() {
        for name in [
            "id",
            "created_at",
            "updated_at",
            "deleted_at",
            "password",
            "password_hash",
            "remember_token",
            "api_token",
            "reset_token_expires_at",
            "client_secret",
            "api_key",
            "api_key_prefix",
            "pin_hash",
            "two_factor_secret",
            "two_factor_confirmed_at",
            "is_admin",
            "Admin",
            "role",
            "roles",
            "role_id",
            "team_role",
            "permissions",
            "email_verified_at",
            "phone_verified_at",
            "balance",
            "credit",
            "credits_left",
        ] {
            assert!(reason(name, false).is_some(), "{name} should stay out");
        }
        assert_eq!(reason("notes", true), Some("#[serde(skip)]"));
    }

    #[test]
    fn ordinary_fields_go_in() {
        for name in ["name", "email", "sku", "price", "is_active", "published_at", "category_id", "user_id", "owner"] {
            assert_eq!(reason(name, false), None, "{name} should go in");
        }
    }
}
