<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

/**
 * Identifies model columns that must never enter generated tables, forms, validation rules, or search.
 *
 * Keeps the exact word and root lists of the Rust and Go generators, plus Eloquent Model::$hidden.
 */
final class SensitiveFields
{
    /** @var list<string> */
    private const array APP_MANAGED = ['id', 'created_at', 'updated_at', 'deleted_at'];

    /** @var list<string> */
    private const array CREDENTIAL = [
        'password', 'passwd', 'pwd', 'pass', 'passphrase', 'pin', 'otp', 'totp', 'mfa', 'token', 'secret', 'key',
        'salt', 'hash', 'hashed', 'encrypted', 'credential', 'credentials', 'recovery', 'factor', '2fa', 'nonce',
        'signature',
    ];

    /** @var list<string> */
    private const array CREDENTIAL_ROOTS = [
        'passw', 'passcode', 'token', 'secret', 'apikey', 'privkey', 'privatekey', 'twofactor',
    ];

    /** @var list<string> */
    private const array GRANTS = [
        'owner', 'owners', 'admin', 'administrator', 'superuser', 'super', 'staff', 'role', 'roles', 'permission',
        'permissions', 'scope', 'scopes', 'ability', 'abilities', 'privilege', 'privileges', 'access', 'verified',
        'locked', 'banned', 'blocked', 'suspended', 'disabled',
    ];

    /** @var list<string> */
    private const array GRANTS_ROOTS = ['admin', 'superuser'];

    /** @var list<string> */
    private const array USER_ACTIVE = ['active', 'inactive', 'enabled'];

    /** @var list<string> */
    private const array MONEY = ['balance', 'credit', 'credits', 'wallet', 'points', 'salary', 'payout', 'payouts'];

    /** @var list<string> */
    private const array PERSONAL = ['ssn', 'national', 'passport', 'iban', 'bank', 'card', 'cvv', 'cvc', 'cccd', 'cmnd'];

    /**
     * Returns why the column or field name stays out of generated code, or SensitiveReason::None if allowed.
     */
    public static function reason(
        string $name,
        bool $hidden = false,
        bool $primaryKey = false,
        bool $userModel = false,
    ): SensitiveReason {
        $snake = self::snake($name);
        if ($hidden) {
            return SensitiveReason::Hidden;
        }
        if ($primaryKey || in_array($snake, self::APP_MANAGED, true)) {
            return SensitiveReason::SetByApp;
        }

        $words = array_values(array_filter(
            explode('_', $snake),
            static fn (string $word): bool => $word !== '',
        ));

        if (self::hasWord($words, self::CREDENTIAL) || self::hasRoot($words, self::CREDENTIAL_ROOTS)) {
            return SensitiveReason::Credential;
        }
        if (
            self::hasWord($words, self::GRANTS)
            || self::hasRoot($words, self::GRANTS_ROOTS)
            || ($userModel && self::hasWord($words, self::USER_ACTIVE))
        ) {
            return SensitiveReason::GrantsAccess;
        }
        if (self::hasWord($words, self::MONEY)) {
            return SensitiveReason::Money;
        }
        if (self::hasWord($words, self::PERSONAL)) {
            return SensitiveReason::Personal;
        }

        return SensitiveReason::None;
    }

    /**
     * Reports whether a column name is a credential, secret, or sensitive personal identifier that must never
     * be indexed by panel-wide global search.
     */
    public static function forbiddenInGlobalSearch(string $name): SensitiveReason
    {
        return match (self::reason($name)) {
            SensitiveReason::Credential => SensitiveReason::Credential,
            SensitiveReason::Personal => SensitiveReason::Personal,
            default => SensitiveReason::None,
        };
    }

    /**
     * Converts camelCase or PascalCase to lowercase snake_case: isAdmin → is_admin, CategoryID → category_id,
     * APIKey → apikey; snake_case names stay as-is in lowercase.
     */
    public static function snake(string $name): string
    {
        $out = '';
        $previousLower = false;
        $length = strlen($name);

        for ($i = 0; $i < $length; $i++) {
            $byte = ord($name[$i]);
            $isAsciiUpper = $byte >= 65 && $byte <= 90;
            $isAsciiLowerOrDigit = ($byte >= 97 && $byte <= 122) || ($byte >= 48 && $byte <= 57);

            if ($isAsciiUpper && $previousLower) {
                $out .= '_';
            }
            $previousLower = $isAsciiLowerOrDigit;
            $out .= $isAsciiUpper ? chr($byte + 32) : $name[$i];
        }

        return $out;
    }

    /**
     * @param  list<string>  $words
     * @param  list<string>  $list
     */
    private static function hasWord(array $words, array $list): bool
    {
        foreach ($words as $word) {
            if (in_array($word, $list, true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  list<string>  $words
     * @param  list<string>  $roots
     */
    private static function hasRoot(array $words, array $roots): bool
    {
        foreach ($words as $word) {
            foreach ($roots as $root) {
                if (str_contains($word, $root)) {
                    return true;
                }
            }
        }

        return false;
    }
}
