<?php

declare(strict_types=1);

namespace Tinoleaf\Auth;

use RuntimeException;
use Tinoleaf\Schema\Locale;

/**
 * Formats User-Agent strings into localized `"Browser on OS"` labels and computes HMAC-SHA256
 * session digests for `GET {path}/_profile/sessions` (matching `go/http_profile.go`).
 */
final class UserAgentFormatter
{
    /** @var list<array{0: string, 1: string}> */
    private const array BROWSERS = [
        ['Edg/', 'Edge'],
        ['OPR/', 'Opera'],
        ['Firefox/', 'Firefox'],
        ['Chrome/', 'Chrome'],
        ['Safari/', 'Safari'],
    ];

    /** @var list<array{0: string, 1: string}> */
    private const array SYSTEMS = [
        ['iPhone', 'iOS'],
        ['iPad', 'iPadOS'],
        ['Android', 'Android'],
        ['Windows', 'Windows'],
        ['Mac OS X', 'macOS'],
        ['Linux', 'Linux'],
    ];

    public static function format(?string $userAgent, Locale $locale = Locale::Vi): string
    {
        $ua = $userAgent ?? '';
        $browser = self::pick($ua, self::BROWSERS);
        $system = self::pick($ua, self::SYSTEMS);

        $unknown = $locale === Locale::En ? 'Unknown browser' : 'Trình duyệt không rõ';
        $on = $locale === Locale::En ? 'on' : 'trên';

        if ($browser !== '' && $system !== '') {
            return "{$browser} {$on} {$system}";
        }
        if ($browser !== '') {
            return $browser;
        }
        if ($system !== '') {
            return "{$unknown} {$on} {$system}";
        }

        return $unknown;
    }

    /**
     * Computes the 32-hex-character (16-byte) HMAC-SHA256 digest exposed in place of raw session IDs.
     */
    public static function sessionDigest(string $appKey, string $sessionId): string
    {
        if ($appKey === '') {
            throw new RuntimeException('Tinoleaf: app.key is required to hash session identifiers.');
        }

        $hmac = hash_hmac('sha256', 'tinoleaf-session:'.$sessionId, $appKey);

        return substr($hmac, 0, 32);
    }

    /** @param  list<array{0: string, 1: string}>  $pairs */
    private static function pick(string $userAgent, array $pairs): string
    {
        if ($userAgent === '') {
            return '';
        }

        foreach ($pairs as [$needle, $label]) {
            if (str_contains($userAgent, $needle)) {
                return $label;
            }
        }

        return '';
    }
}
