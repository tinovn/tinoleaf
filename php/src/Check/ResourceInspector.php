<?php

declare(strict_types=1);

namespace Tinoleaf\Check;

use Illuminate\Database\Eloquent\Model;
use ReflectionClass;
use ReflectionMethod;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Resource;

/**
 * Static (no-database) metadata inspector for a `Resource` class, its Eloquent model, its deny-by-default
 * policy methods, and sensitive-column guards.
 */
final class ResourceInspector
{
    /** @var list<string> */
    public const array REQUIRED_POLICY_METHODS = [
        'viewAny',
        'view',
        'create',
        'update',
        'delete',
    ];

    /** @var list<string> */
    private const array CREDENTIAL_WORDS = [
        'password', 'passwd', 'pwd', 'pass', 'passphrase', 'pin', 'otp', 'totp', 'mfa', 'token',
        'secret', 'key', 'salt', 'hash', 'hashed', 'encrypted', 'credential', 'credentials',
        'recovery', 'factor', '2fa', 'nonce', 'signature',
    ];

    /** @var list<string> */
    private const array CREDENTIAL_ROOTS = [
        'passw', 'passcode', 'token', 'secret', 'apikey', 'privkey', 'privatekey', 'twofactor',
    ];

    /** @var list<string> */
    private const array GRANTS_WORDS = [
        'owner', 'owners', 'admin', 'administrator', 'superuser', 'super', 'staff', 'role', 'roles',
        'permission', 'permissions', 'scope', 'scopes', 'ability', 'abilities', 'privilege',
        'privileges', 'access', 'verified', 'locked', 'banned', 'blocked', 'suspended', 'disabled',
    ];

    /** @var list<string> */
    private const array GRANTS_ROOTS = ['admin', 'superuser'];

    /** @var list<string> */
    private const array MONEY_WORDS = [
        'balance', 'credit', 'credits', 'wallet', 'points', 'salary', 'payout', 'payouts',
    ];

    /** @var list<string> */
    private const array PERSONAL_WORDS = [
        'ssn', 'national', 'passport', 'iban', 'bank', 'card', 'cvv', 'cvc', 'cccd', 'cmnd',
    ];

    /**
     * Validates static class, model, policy, and global-search declarations of `$resourceClass`.
     *
     * @param  class-string<\Tinoleaf\Resource>|string  $resourceClass
     * @return array{slug: string, modelClass: class-string<Model>, table: string, keyName: string, softDeletes: bool}
     */
    public static function inspect(string $panelId, string $resourceClass): array
    {
        if (! class_exists($resourceClass) || ! is_subclass_of($resourceClass, Resource::class)) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "resource `{$resourceClass}` must be a concrete subclass of `Tinoleaf\\Resource`.",
            );
        }

        $reflection = new ReflectionClass($resourceClass);
        if ($reflection->isAbstract()) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "resource `{$resourceClass}` cannot be abstract.",
            );
        }

        $slug = $resourceClass::slug();
        if (! PanelChecker::isValidSlug($slug)) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "slug `{$slug}` must use lowercase letters, digits and `-`.",
            );
        }

        $modelClass = $resourceClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass) || ! is_subclass_of($modelClass, Model::class)) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "resource `{$slug}`: `protected static string \$model` must name a concrete Eloquent `Model` class.",
            );
        }

        $modelReflection = new ReflectionClass($modelClass);
        if ($modelReflection->isAbstract()) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "resource `{$slug}`: model `{$modelClass}` cannot be abstract.",
            );
        }

        $policy = $resourceClass::resolvePolicy();
        if ($policy === null) {
            $policyHint = $resourceClass::policyClass() ?? 'Gate::policy(...)';
            throw PanelConfigurationException::forPanel(
                $panelId,
                "resource `{$slug}`: no Policy found for model `{$modelClass}` ({$policyHint}). Every resource policy is required and nothing is allowed by default.",
            );
        }

        foreach (self::REQUIRED_POLICY_METHODS as $method) {
            if (! method_exists($policy, $method) || ! (new ReflectionMethod($policy, $method))->isPublic()) {
                $policyClass = $policy::class;
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "resource `{$slug}`: no `{$method}` policy method on `{$policyClass}`. Every policy (`viewAny`, `view`, `create`, `update`, `delete`) is required and nothing is allowed by default.",
                );
            }
        }

        /** @var Model $modelInstance */
        $modelInstance = new $modelClass;
        $hiddenColumns = array_map(strval(...), $modelInstance->getHidden());

        self::checkGlobalSearchColumns($panelId, $slug, $resourceClass::globallySearchableColumns(), $hiddenColumns);

        return [
            'slug' => $slug,
            'modelClass' => $modelClass,
            'table' => $modelInstance->getTable(),
            'keyName' => $modelInstance->getKeyName(),
            'softDeletes' => $resourceClass::softDeleteColumn() !== null,
        ];
    }

    /**
     * @param  array<int, mixed>  $columns
     * @param  list<string>  $hiddenColumns
     */
    public static function checkGlobalSearchColumns(
        string $panelId,
        string $slug,
        array $columns,
        array $hiddenColumns = [],
    ): void {
        $seen = [];
        foreach ($columns as $column) {
            if (! is_string($column) || ! PanelChecker::isPlainIdentifier($column)) {
                $display = is_string($column) ? $column : get_debug_type($column);
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` global search: column `{$display}` must have a plain identifier (letters, digits, `_`). Remove it from globallySearchableColumns().",
                );
            }

            if (isset($seen[$column])) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` global search: duplicate column `{$column}` in globallySearchableColumns(). List each column once.",
                );
            }
            $seen[$column] = true;

            $isHidden = in_array($column, $hiddenColumns, true);
            $reason = self::forbiddenInGlobalSearch($column, $isHidden);
            if ($reason !== null) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` global search: sensitive column `{$column}` ({$reason}) cannot be indexed in global search. Remove it from globallySearchableColumns().",
                );
            }
        }
    }

    public static function forbiddenInGlobalSearch(string $column, bool $isHidden = false): ?string
    {
        if ($isHidden) {
            return 'hidden on model';
        }

        $reason = self::sensitiveReason($column, false, false, false);

        return in_array($reason, ['credential or secret', 'personal data'], true) ? $reason : null;
    }

    /**
     * Returns the English reason a column/field is sensitive (matching `go/internal/commands/sensitive.go`),
     * or null when it is safe.
     */
    public static function sensitiveReason(
        string $name,
        bool $isHidden,
        bool $isKey,
        bool $isUserModel,
    ): ?string {
        if ($isHidden) {
            return 'hidden on model';
        }

        $snake = self::toSnakeWords($name);
        if ($isKey || in_array($snake, ['id', 'created_at', 'updated_at', 'deleted_at'], true)) {
            return 'set by the app';
        }

        $words = array_values(array_filter(explode('_', $snake), static fn (string $w): bool => $w !== ''));

        if (self::matchesWord($words, self::CREDENTIAL_WORDS) || self::matchesRoot($words, self::CREDENTIAL_ROOTS)) {
            return 'credential or secret';
        }

        if (
            self::matchesWord($words, self::GRANTS_WORDS)
            || self::matchesRoot($words, self::GRANTS_ROOTS)
            || ($isUserModel && self::matchesWord($words, ['active', 'inactive', 'enabled']))
        ) {
            return 'grants access';
        }

        if (self::matchesWord($words, self::MONEY_WORDS)) {
            return 'money or credit the user holds';
        }

        if (self::matchesWord($words, self::PERSONAL_WORDS)) {
            return 'personal data';
        }

        return null;
    }

    /**
     * @param  list<string>  $words
     * @param  list<string>  $targets
     */
    private static function matchesWord(array $words, array $targets): bool
    {
        foreach ($words as $word) {
            if (in_array($word, $targets, true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  list<string>  $words
     * @param  list<string>  $roots
     */
    private static function matchesRoot(array $words, array $roots): bool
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

    private static function toSnakeWords(string $name): string
    {
        $out = '';
        $prevLowerOrDigit = false;
        $len = strlen($name);

        for ($i = 0; $i < $len; $i++) {
            $ch = $name[$i];
            $ord = ord($ch);
            $isUpper = $ord >= 65 && $ord <= 90;
            $isLowerOrDigit = ($ord >= 97 && $ord <= 122) || ($ord >= 48 && $ord <= 57);

            if ($isUpper && $prevLowerOrDigit) {
                $out .= '_';
            }

            $prevLowerOrDigit = $isLowerOrDigit;
            $out .= $isUpper ? strtolower($ch) : $ch;
        }

        return $out;
    }
}
