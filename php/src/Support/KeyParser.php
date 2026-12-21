<?php

declare(strict_types=1);

namespace Tinoleaf\Support;

use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

/**
 * Strict record-key parser (schema/v1/http-contract.md §1, §4):
 * - Integer keys must match `^(0|[1-9][0-9]*)$` and fit in `0..=PHP_INT_MAX` (`"012"`, `"12.0"`, `"-1"` -> null).
 * - String keys (UUID, ULID, custom) keep non-empty UTF-8 without `/` or control characters.
 */
final class KeyParser
{
    public static function parseInt(string $raw): ?int
    {
        if (preg_match('/^(0|[1-9][0-9]*)$/', $raw) !== 1) {
            return null;
        }

        $parsed = filter_var($raw, FILTER_VALIDATE_INT);
        if (! is_int($parsed) || $parsed < 0 || (string) $parsed !== $raw) {
            return null;
        }

        return $parsed;
    }

    public static function parseString(string $raw): ?string
    {
        if ($raw === '' || str_contains($raw, '/') || ! mb_check_encoding($raw, 'UTF-8')) {
            return null;
        }

        if (preg_match('/\p{Cc}/u', $raw) === 1) {
            return null;
        }

        return $raw;
    }

    /**
     * Parses `$raw` according to `$model`'s Eloquent key type and UUID/ULID traits; returns null when
     * `$raw` is malformed so callers can reject with 404 before touching SQL.
     *
     * @param  Model|class-string<Model>  $model
     */
    public static function parseForModel(Model|string $model, string $raw): int|string|null
    {
        $instance = is_string($model) ? new $model : $model;
        $traits = class_uses_recursive($instance::class);

        if (in_array(HasUuids::class, $traits, true)) {
            $str = self::parseString($raw);

            return $str !== null && Str::isUuid($str) ? $str : null;
        }

        if (in_array(HasUlids::class, $traits, true)) {
            $str = self::parseString($raw);

            return $str !== null && Str::isUlid($str) ? $str : null;
        }

        if (in_array($instance->getKeyType(), ['int', 'integer'], true)) {
            return self::parseInt($raw);
        }

        return self::parseString($raw);
    }
}
