<?php

declare(strict_types=1);

namespace Tinoleaf\Support;

/**
 * The URL rules of the package (http-contract.md §2, "luật URL"): isSafeRelative() for links of columns, entries,
 * actions, stats, notifications, the sign-in picture and the context picker endpoint; isSafeExternal() for columns and
 * entries that opt in with externalUrl().
 */
final class UrlRule
{
    public const int MAX_LENGTH = 2048;

    /**
     * Starts with "/", second character is not "/", valid UTF-8, at most 2048 characters, no "\", no whitespace
     * and no control character.
     */
    public static function isSafeRelative(string $url): bool
    {
        if ($url === '' || $url[0] !== '/' || (strlen($url) >= 2 && $url[1] === '/')) {
            return false;
        }
        if (! mb_check_encoding($url, 'UTF-8') || mb_strlen($url, 'UTF-8') > self::MAX_LENGTH) {
            return false;
        }
        if (str_contains($url, '\\')) {
            return false;
        }

        // Separators and controls, as Go's unicode.IsSpace and unicode.IsControl (Rust/Go use the same rule).
        return preg_match('/[\p{Z}\p{Cc}]/u', $url) !== 1;
    }

    /**
     * An address of another site: "https://", or also "http://" when $http, then a host name (with an optional port),
     * without user info, "\", whitespace or control characters, at most 2048 characters.
     */
    public static function isSafeExternal(string $url, bool $http = false): bool
    {
        if (! mb_check_encoding($url, 'UTF-8') || mb_strlen($url, 'UTF-8') > self::MAX_LENGTH) {
            return false;
        }
        $label = '[\p{L}\p{N}_-]+';
        $scheme = $http ? 'https?' : 'https';
        $pattern = "~^{$scheme}://{$label}(?:\\.{$label})*(?::(?<port>[0-9]+))?(?:[/?#][^\\\\\\p{Z}\\p{Cc}]*)?$~Du";
        if (preg_match($pattern, $url, $found) !== 1) {
            return false;
        }

        return ! isset($found['port']) || (int) $found['port'] <= 65535;
    }
}
