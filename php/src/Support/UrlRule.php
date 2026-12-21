<?php

declare(strict_types=1);

namespace Tinoleaf\Support;

/**
 * The single same-origin URL rule of the package (http-contract.md §2, "luật URL"): links of columns, entries,
 * actions, stats, notifications, the sign-in picture and the context picker endpoint.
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
}
