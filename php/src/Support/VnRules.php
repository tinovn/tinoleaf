<?php

declare(strict_types=1);

namespace Tinoleaf\Support;

use InvalidArgumentException;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\VnTextFormat;

/**
 * Single source of truth for Vietnamese identifier validation, normalization, and UTF-8 PII masking
 * (`schema/v1` 1.19, shared test vectors in `schema/v1/fixtures/vn-validation-vectors.json`).
 */
final class VnRules
{
    /** @var list<int> */
    private const array MST_WEIGHTS = [31, 29, 23, 19, 17, 13, 7, 5, 3];

    private function __construct() {}

    /**
     * Validates and normalizes a 12-digit Vietnamese citizen ID (Căn cước / CCCD).
     *
     * Trims surrounding whitespace and strips ASCII grouping spaces (`' '`), then verifies:
     * - Exactly 12 ASCII digits;
     * - First 3 digits != `"000"`;
     * - 4th digit (century & gender code) in `'0'..'3'`.
     *
     * Intentionally does not hardcode a 63-province list so newly assigned or reorganized
     * administrative codes and overseas birth registration codes remain valid.
     */
    public static function validateIdCard(string $raw): string
    {
        $cleaned = str_replace(' ', '', self::trimUnicode($raw));
        if (strlen($cleaned) !== 12 || ! self::isAllAsciiDigits($cleaned)) {
            throw new InvalidArgumentException('Invalid 12-digit Vietnamese ID number.');
        }

        if (substr($cleaned, 0, 3) === '000' || $cleaned[3] < '0' || $cleaned[3] > '3') {
            throw new InvalidArgumentException('Invalid 12-digit Vietnamese ID number.');
        }

        return $cleaned;
    }

    /**
     * Validates and normalizes a Vietnamese tax identification number (Mã số thuế):
     * - 10-digit enterprise code with modulo-11 weighted check digit (`r == 0` rejected);
     * - 13-digit branch code `NNNNNNNNNN-MMM` (`MMM` in `001..999`);
     * - When `$allowPersonalId` is `true` (Circular 86/2024/TT-BTC), also accepts a valid 12-digit citizen ID.
     */
    public static function validateTaxCode(string $raw, bool $allowPersonalId = true): string
    {
        $trimmed = self::trimUnicode($raw);
        $hyphenPos = strpos($trimmed, '-');
        if ($hyphenPos !== false) {
            $left = substr($trimmed, 0, $hyphenPos);
            $right = substr($trimmed, $hyphenPos + 1);
            if (str_contains($right, '-')) {
                throw new InvalidArgumentException('Invalid Vietnamese tax identification number.');
            }

            $leftClean = str_replace(' ', '', self::trimUnicode($left));
            $rightClean = trim($right, ' ');
            if (! self::isValidEnterprise10($leftClean)) {
                throw new InvalidArgumentException('Invalid Vietnamese tax identification number.');
            }
            if (strlen($rightClean) !== 3 || ! self::isAllAsciiDigits($rightClean) || $rightClean === '000') {
                throw new InvalidArgumentException('Invalid Vietnamese tax identification number.');
            }

            return $leftClean.'-'.$rightClean;
        }

        $cleaned = str_replace(' ', '', $trimmed);
        if (strlen($cleaned) === 10) {
            if (self::isValidEnterprise10($cleaned)) {
                return $cleaned;
            }

            throw new InvalidArgumentException('Invalid Vietnamese tax identification number.');
        }

        if (strlen($cleaned) === 12 && $allowPersonalId) {
            try {
                return self::validateIdCard($cleaned);
            } catch (InvalidArgumentException) {
                throw new InvalidArgumentException('Invalid Vietnamese tax identification number.');
            }
        }

        throw new InvalidArgumentException('Invalid Vietnamese tax identification number.');
    }

    /**
     * Validates and normalizes a Vietnamese phone number:
     * - Strips spaces, tabs, `'.'`, `'-'`, `'('`, `')'`;
     * - Accepts `0...` or `+84...`;
     * - Mobile: 9 national digits starting with `3`, `5`, `7`, `8`, or `9`;
     * - Fixed landline (when `$allowLandline` is `true`): 10 national digits starting with `2`;
     * - Outputs `+84...` when `$e164` is `true`, otherwise `0...`.
     */
    public static function validatePhone(string $raw, bool $allowLandline = false, bool $e164 = false): string
    {
        $trimmed = self::trimUnicode($raw);
        $cleaned = str_replace([' ', "\t", '.', '-', '(', ')'], '', $trimmed);

        if (str_starts_with($cleaned, '+84')) {
            $nat = substr($cleaned, 3);
        } elseif (str_starts_with($cleaned, '0')) {
            $nat = substr($cleaned, 1);
        } else {
            throw new InvalidArgumentException('Invalid Vietnamese phone number.');
        }

        if (! self::isAllAsciiDigits($nat)) {
            throw new InvalidArgumentException('Invalid Vietnamese phone number.');
        }

        $first = $nat[0];
        $natLen = strlen($nat);
        $validMobile = $natLen === 9 && in_array($first, ['3', '5', '7', '8', '9'], true);
        $validLandline = $allowLandline && $natLen === 10 && $first === '2';

        if (! $validMobile && ! $validLandline) {
            throw new InvalidArgumentException('Invalid Vietnamese phone number.');
        }

        return ($e164 ? '+84' : '0').$nat;
    }

    /**
     * Masks a UTF-8 string by keeping `$keepStart` leading and `$keepEnd` trailing Unicode characters
     * and replacing the middle with `'*'`. Empty strings stay empty; strings of length
     * `<= $keepStart + $keepEnd` are replaced completely with `max($len, 4)` asterisks.
     */
    public static function maskText(string $raw, int $keepStart, int $keepEnd): string
    {
        if ($raw === '') {
            return '';
        }

        $keepStart = max(0, $keepStart);
        $keepEnd = max(0, $keepEnd);

        $chars = mb_str_split($raw, 1, 'UTF-8');
        $len = count($chars);

        if ($len <= $keepStart + $keepEnd) {
            return str_repeat('*', max($len, 4));
        }

        $prefix = $keepStart > 0 ? implode('', array_slice($chars, 0, $keepStart)) : '';
        $suffix = $keepEnd > 0 ? implode('', array_slice($chars, $len - $keepEnd)) : '';

        return $prefix.str_repeat('*', $len - $keepStart - $keepEnd).$suffix;
    }

    /** Masks a Vietnamese citizen ID by keeping only the last 4 characters (`079201001234` -> `********1234`). */
    public static function maskVnId(string $raw): string
    {
        return self::maskText($raw, 0, 4);
    }

    /**
     * Masks a Vietnamese phone number:
     * - `+84...` (`>= 11` chars): keeps 5 leading and 4 trailing characters (`+84901234567` -> `+8490***4567`);
     * - `0...` (`>= 9` chars): keeps 3 leading and 4 trailing characters (`0901234567` -> `090***4567`);
     * - Short strings `<= 4` chars: `"****"`;
     * - Short strings `5..7` chars: keeps 2 trailing characters;
     * - Other strings `>= 8` chars: keeps 4 trailing characters.
     */
    public static function maskVnPhone(string $raw): string
    {
        if ($raw === '') {
            return '';
        }

        $len = mb_strlen($raw, 'UTF-8');
        if (str_starts_with($raw, '+84') && $len >= 11) {
            return self::maskText($raw, 5, 4);
        }
        if (str_starts_with($raw, '0') && $len >= 9) {
            return self::maskText($raw, 3, 4);
        }
        if ($len <= 4) {
            return '****';
        }
        if ($len < 8) {
            return self::maskText($raw, 0, 2);
        }

        return self::maskText($raw, 0, 4);
    }

    public static function normalize(VnTextFormat $format, bool $phoneE164, string $raw): string
    {
        return match ($format) {
            VnTextFormat::TaxCode => self::validateTaxCode($raw, true),
            VnTextFormat::EnterpriseTaxCode => self::validateTaxCode($raw, false),
            VnTextFormat::Cccd => self::validateIdCard($raw),
            VnTextFormat::Phone => self::validatePhone($raw, false, $phoneE164),
            VnTextFormat::PhoneWithLandline => self::validatePhone($raw, true, $phoneE164),
        };
    }

    /**
     * Localized `422` validation message for `$format` without echoing raw user input.
     */
    public static function errorMessage(Locale $locale, VnTextFormat $format, string $label): string
    {
        return match ($format) {
            VnTextFormat::TaxCode, VnTextFormat::EnterpriseTaxCode => $locale === Locale::En
                ? "The {$label} field must be a valid Vietnamese tax identification number."
                : "Trường {$label} không phải mã số thuế Việt Nam hợp lệ.",
            VnTextFormat::Cccd => $locale === Locale::En
                ? "The {$label} field must be a valid 12-digit Vietnamese ID number."
                : "Trường {$label} phải là số căn cước hợp lệ gồm 12 chữ số.",
            VnTextFormat::Phone, VnTextFormat::PhoneWithLandline => $locale === Locale::En
                ? "The {$label} field must be a valid Vietnamese phone number."
                : "Trường {$label} không phải số điện thoại Việt Nam hợp lệ.",
        };
    }

    public static function invalidUnmaskedMessage(Locale $locale): string
    {
        return $locale === Locale::En
            ? 'The unmasked parameter must be 0, 1, true, or false.'
            : 'Tham số unmasked chỉ nhận 0, 1, true hoặc false.';
    }

    /**
     * Reports whether a generated row link URL embeds a masked attribute's raw value
     * in plain, percent-encoded/decoded, or digits-only form (minimum 6 characters).
     */
    public static function maskedUrlLeaksRaw(string $url, string $raw): bool
    {
        $trimmed = self::trimUnicode($raw);
        if ($trimmed === '' || $url === '') {
            return false;
        }
        $decoded = rawurldecode($url);
        $urlLower = mb_strtolower($url, 'UTF-8');
        $decodedLower = mb_strtolower($decoded, 'UTF-8');

        if (mb_strlen($trimmed, 'UTF-8') >= 6) {
            $rawLower = mb_strtolower($trimmed, 'UTF-8');
            if (str_contains($urlLower, $rawLower) || str_contains($decodedLower, $rawLower)) {
                return true;
            }
            $encodedLower = strtolower(rawurlencode($trimmed));
            if (str_contains($urlLower, $encodedLower)) {
                return true;
            }
        }

        $digits = preg_replace('/[^0-9]/', '', $trimmed) ?? '';
        if (strlen($digits) >= 6) {
            $strippedUrl = str_replace([' ', '-', '.', '(', ')'], '', $decoded);
            if (str_contains($url, $digits) || str_contains($decoded, $digits) || str_contains($strippedUrl, $digits)) {
                return true;
            }
            if (str_starts_with($digits, '0') && strlen($digits) >= 7) {
                $rest = substr($digits, 1);
                if (str_contains($strippedUrl, '84'.$rest)) {
                    return true;
                }
            } elseif (str_starts_with($digits, '84') && strlen($digits) >= 8) {
                $rest = substr($digits, 2);
                if (str_contains($strippedUrl, '0'.$rest)) {
                    return true;
                }
            }
        }

        return false;
    }

    private static function isValidEnterprise10(string $s): bool
    {
        if (strlen($s) !== 10 || ! self::isAllAsciiDigits($s)) {
            return false;
        }
        if (substr($s, 0, 2) === '00' || substr($s, 2, 7) === '0000000') {
            return false;
        }

        $sum = 0;
        for ($i = 0; $i < 9; $i++) {
            $sum += self::MST_WEIGHTS[$i] * (ord($s[$i]) - 48);
        }
        $rem = $sum % 11;

        return $rem !== 0 && (10 - $rem) === (ord($s[9]) - 48);
    }

    private static function isAllAsciiDigits(string $s): bool
    {
        return $s !== '' && preg_match('/\A[0-9]+\z/', $s) === 1;
    }

    private static function trimUnicode(string $s): string
    {
        return mb_trim($s);
    }
}
