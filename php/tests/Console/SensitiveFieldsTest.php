<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console;

use PHPUnit\Framework\TestCase;
use Tinoleaf\Console\Support\SensitiveFields;
use Tinoleaf\Console\Support\SensitiveReason;

/**
 * Ports go/internal/commands/sensitive_test.go plus hidden-attribute and global-search checks.
 */
final class SensitiveFieldsTest extends TestCase
{
    public function test_credentials_privileges_balances_and_personal_data_stay_out(): void
    {
        $sensitiveNames = [
            'id', 'created_at', 'updated_at', 'deleted_at', 'password', 'password_hash', 'passwd', 'pwd', 'pin',
            'pin_code', 'otp', 'otp_secret', 'encrypted_password', 'hashed_password', 'remember_token', 'api_token',
            'reset_token_expires_at', 'client_secret', 'api_key', 'api_key_prefix', 'private_key', 'ssh_key',
            'access_key', 'salt', 'credentials', 'recovery_codes', 'two_factor_secret', 'two_factor_confirmed_at',
            'is_admin', 'Admin', 'is_super_admin', 'is_superuser', 'is_staff', 'access_level', 'role', 'roles',
            'role_id', 'team_role', 'permissions', 'scopes', 'abilities', 'verified', 'is_verified',
            'email_verified_at', 'phone_verified_at', 'is_locked', 'locked_at', 'is_banned', 'banned_at',
            'is_blocked', 'suspended_at', 'is_disabled', 'disabled_at', 'balance', 'wallet_balance', 'balance_vnd',
            'credit', 'credits_left', 'loyalty_points', 'salary', 'ssn', 'national_id', 'passport_number',
            'bank_account', 'card_number', 'cccd', 'cmnd', 'superadmin', 'isAdmin', 'apikey', 'authtoken',
            'accessToken', 'privatekey', 'passcode', 'twofactor', 'owner_id', 'is_owner', 'cvv', 'cvc',
            'ID', 'CreatedAt', 'Password', 'PasswordHash', 'RememberToken', 'APIKey', 'APIToken', 'IsAdmin',
            'IsSuperAdmin', 'EmailVerifiedAt', 'TwoFactorSecret', 'OwnerID', 'WalletBalance', 'CardNumber',
        ];

        foreach ($sensitiveNames as $name) {
            $this->assertNotSame(
                SensitiveReason::None,
                SensitiveFields::reason($name),
                "{$name} should stay out",
            );
        }

        $this->assertSame(SensitiveReason::Hidden, SensitiveFields::reason('notes', hidden: true));
        $this->assertSame(SensitiveReason::SetByApp, SensitiveFields::reason('code', primaryKey: true));
        $this->assertSame(SensitiveReason::GrantsAccess, SensitiveFields::reason('IsActive', userModel: true));
        $this->assertSame(SensitiveReason::GrantsAccess, SensitiveFields::reason('is_inactive', userModel: true));
        $this->assertSame(SensitiveReason::GrantsAccess, SensitiveFields::reason('is_enabled', userModel: true));

        $this->assertSame(SensitiveReason::Credential, SensitiveFields::forbiddenInGlobalSearch('api_token'));
        $this->assertSame(SensitiveReason::Personal, SensitiveFields::forbiddenInGlobalSearch('cccd'));
        $this->assertSame(SensitiveReason::None, SensitiveFields::forbiddenInGlobalSearch('is_admin'));
        $this->assertSame(SensitiveReason::None, SensitiveFields::forbiddenInGlobalSearch('name'));
    }

    public function test_ordinary_fields_go_in(): void
    {
        $ordinaryNames = [
            'name', 'email', 'sku', 'price', 'compare_price', 'is_active', 'is_visible', 'is_pinned', 'published_at',
            'category_id', 'user_id', 'stock', 'isVisible', 'categoryId', 'description', 'phone', 'tier', 'tax_rate',
            'root_id', 'is_approved',
            'Name', 'SKU', 'CategoryID', 'ComparePrice', 'IsVisible', 'IsActive', 'PlacedAt', 'CustomerID', 'Total',
        ];

        foreach ($ordinaryNames as $name) {
            $this->assertSame(
                SensitiveReason::None,
                SensitiveFields::reason($name),
                "{$name} should go in",
            );
        }
    }
}
