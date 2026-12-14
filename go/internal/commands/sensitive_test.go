package commands

import "testing"

func TestCredentialsPrivilegesBalancesAndPersonalDataStayOut(t *testing.T) {
	for _, name := range []string{
		"id", "created_at", "updated_at", "deleted_at", "password", "password_hash", "passwd", "pwd", "pin",
		"pin_code", "otp", "otp_secret", "encrypted_password", "hashed_password", "remember_token", "api_token",
		"reset_token_expires_at", "client_secret", "api_key", "api_key_prefix", "private_key", "ssh_key",
		"access_key", "salt", "credentials", "recovery_codes", "two_factor_secret", "two_factor_confirmed_at",
		"is_admin", "Admin", "is_super_admin", "is_superuser", "is_staff", "access_level", "role", "roles",
		"role_id", "team_role", "permissions", "scopes", "abilities", "verified", "is_verified",
		"email_verified_at", "phone_verified_at", "is_locked", "locked_at", "is_banned", "banned_at",
		"is_blocked", "suspended_at", "is_disabled", "disabled_at", "balance", "wallet_balance", "balance_vnd",
		"credit", "credits_left", "loyalty_points", "salary", "ssn", "national_id", "passport_number",
		"bank_account", "card_number", "superadmin", "isAdmin", "apikey", "authtoken", "accessToken",
		"privatekey", "passcode", "twofactor", "owner_id", "is_owner", "cvv", "cvc",
		// Go field names.
		"ID", "CreatedAt", "Password", "PasswordHash", "RememberToken", "APIKey", "APIToken", "IsAdmin",
		"IsSuperAdmin", "EmailVerifiedAt", "TwoFactorSecret", "OwnerID", "WalletBalance", "CardNumber",
	} {
		if SensitiveReason(name, false, false, false) == ReasonNone {
			t.Errorf("%s should stay out", name)
		}
	}
	if r := SensitiveReason("notes", true, false, false); r != ReasonJSONSkip {
		t.Errorf("json skip: %v", r)
	}
	if r := SensitiveReason("code", false, true, false); r != ReasonSetByApp {
		t.Errorf("key: %v", r)
	}
	if r := SensitiveReason("IsActive", false, false, true); r != ReasonGrantsAccess {
		t.Errorf("is_active of the user model: %v", r)
	}
}

func TestOrdinaryFieldsGoIn(t *testing.T) {
	for _, name := range []string{
		"name", "email", "sku", "price", "compare_price", "is_active", "is_visible", "is_pinned", "published_at",
		"category_id", "user_id", "stock", "isVisible", "categoryId", "description", "phone", "tier", "tax_rate",
		"root_id", "is_approved",
		// Go field names.
		"Name", "SKU", "CategoryID", "ComparePrice", "IsVisible", "IsActive", "PlacedAt", "CustomerID", "Total",
	} {
		if r := SensitiveReason(name, false, false, false); r != ReasonNone {
			t.Errorf("%s should go in, got %v", name, r)
		}
	}
}
