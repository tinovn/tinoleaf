<?php

declare(strict_types=1);

namespace Tinoleaf\Auth;

/**
 * Pure RFC 6238 TOTP (HMAC-SHA1, 6 digits, 30s step, ±1 drift), RFC 4648 Base32 (unpadded),
 * Crockford Base32 recovery codes (`XXXXX-XXXXX`), and `otpauth://` URI helpers.
 */
final class Totp
{
    public const int PERIOD = 30;

    public const int DIGITS = 6;

    public const int SECRET_BYTES = 20;

    public const int MIN_SECRET_BYTES = 16;

    public const int RECOVERY_CODE_COUNT = 8;

    public const string BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

    public const string RECOVERY_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

    /**
     * Generates a 160-bit (20-byte) random secret encoded as 32 unpadded Base32 characters.
     */
    public static function generateSecret(): string
    {
        return self::base32Encode(random_bytes(self::SECRET_BYTES));
    }

    public static function nowStep(?int $timestamp = null): int
    {
        return intdiv($timestamp ?? time(), self::PERIOD);
    }

    /**
     * Computes the 6-digit RFC 6238 SHA-1 code for a Base32 secret at time step `$step`.
     * Returns `""` when `$secret` is not valid Base32 or `$step < 0`.
     */
    public static function codeAt(string $secret, int $step): string
    {
        if ($step < 0) {
            return '';
        }

        $key = self::base32Decode($secret);
        if ($key === null) {
            return '';
        }

        $counter = pack('J', $step);
        $digest = hash_hmac('sha1', $counter, $key, true);
        $offset = ord($digest[19]) & 0x0F;

        /** @var array{1: int}|false $unpacked */
        $unpacked = unpack('N', substr($digest, $offset, 4));
        if ($unpacked === false) {
            return '';
        }

        $value = ($unpacked[1] & 0x7FFFFFFF) % 1_000_000;

        return sprintf('%06d', $value);
    }

    /**
     * Returns the matched time step in `[$nowStep - 1, $nowStep + 1]` strictly greater than `$lastStep`,
     * or `0` if none matches.
     */
    public static function matchingStep(string $secret, string $code, int $nowStep, int $lastStep): int
    {
        $typed = preg_replace('/\s+/u', '', $code) ?? '';
        if (strlen($typed) !== self::DIGITS || ! ctype_digit($typed)) {
            return 0;
        }

        if (self::base32Decode($secret) === null) {
            return 0;
        }

        for ($step = $nowStep - 1; $step <= $nowStep + 1; $step++) {
            if ($step > $lastStep && $step >= 0) {
                $candidate = self::codeAt($secret, $step);
                if ($candidate !== '' && hash_equals($candidate, $typed)) {
                    return $step;
                }
            }
        }

        return 0;
    }

    /**
     * Formats a Base32 secret in space-separated groups of 4 characters for manual entry.
     */
    public static function groupSecret(string $secret): string
    {
        if ($secret === '') {
            return '';
        }

        return implode(' ', str_split($secret, 4));
    }

    /**
     * Builds the `otpauth://totp/{issuer}:{account}?...` URI read by authenticator apps.
     */
    public static function otpauthUri(string $issuer, string $account, string $secret): string
    {
        $escapedIssuer = self::percentEncode($issuer);

        return sprintf(
            'otpauth://totp/%s:%s?secret=%s&issuer=%s&algorithm=SHA1&digits=%d&period=%d',
            $escapedIssuer,
            self::percentEncode($account),
            $secret,
            $escapedIssuer,
            self::DIGITS,
            self::PERIOD,
        );
    }

    /**
     * Generates one 50-bit random Crockford Base32 recovery code formatted as `XXXXX-XXXXX`.
     */
    public static function generateRecoveryCode(): string
    {
        $bytes = random_bytes(10);
        $out = '';
        for ($i = 0; $i < 10; $i++) {
            if ($i === 5) {
                $out .= '-';
            }
            $out .= self::RECOVERY_ALPHABET[ord($bytes[$i]) & 31];
        }

        return $out;
    }

    /**
     * Normalizes a user-typed recovery code to uppercase `XXXXX-XXXXX` (stripping spaces and dashes).
     */
    public static function normalizeRecoveryCode(string $code): string
    {
        $plain = '';
        $length = strlen($code);
        for ($i = 0; $i < $length; $i++) {
            $ch = $code[$i];
            if (($ch >= '0' && $ch <= '9') || ($ch >= 'A' && $ch <= 'Z')) {
                $plain .= $ch;
            } elseif ($ch >= 'a' && $ch <= 'z') {
                $plain .= strtoupper($ch);
            }
        }

        if (strlen($plain) === 10) {
            return substr($plain, 0, 5).'-'.substr($plain, 5, 5);
        }

        return $plain;
    }

    /**
     * Reports whether `$code` has 10 ASCII alphanumeric characters (distinguishing recovery codes from 6-digit TOTP).
     */
    public static function isRecoveryCode(string $code): bool
    {
        $count = 0;
        $length = strlen($code);
        for ($i = 0; $i < $length; $i++) {
            $ch = $code[$i];
            if (($ch >= '0' && $ch <= '9') || ($ch >= 'A' && $ch <= 'Z') || ($ch >= 'a' && $ch <= 'z')) {
                $count++;
            }
        }

        return $count === 10;
    }

    public static function base32Encode(string $bytes): string
    {
        if ($bytes === '') {
            return '';
        }

        $buffer = 0;
        $bitsLeft = 0;
        $out = '';
        $length = strlen($bytes);

        for ($i = 0; $i < $length; $i++) {
            $buffer = ($buffer << 8) | ord($bytes[$i]);
            $bitsLeft += 8;
            while ($bitsLeft >= 5) {
                $bitsLeft -= 5;
                $out .= self::BASE32_ALPHABET[($buffer >> $bitsLeft) & 0x1F];
                $buffer &= (1 << $bitsLeft) - 1;
            }
        }

        if ($bitsLeft > 0) {
            $out .= self::BASE32_ALPHABET[($buffer << (5 - $bitsLeft)) & 0x1F];
        }

        return $out;
    }

    public static function base32Decode(string $encoded): ?string
    {
        if ($encoded === '') {
            return '';
        }

        $length = strlen($encoded);
        if (in_array($length % 8, [1, 3, 6], true)) {
            return null;
        }

        $buffer = 0;
        $bitsLeft = 0;
        $out = '';

        for ($i = 0; $i < $length; $i++) {
            $ord = ord($encoded[$i]);
            if ($ord >= 65 && $ord <= 90) {
                $val = $ord - 65;
            } elseif ($ord >= 50 && $ord <= 55) {
                $val = $ord - 24;
            } else {
                return null;
            }

            $buffer = ($buffer << 5) | $val;
            $bitsLeft += 5;
            if ($bitsLeft >= 8) {
                $bitsLeft -= 8;
                $out .= chr(($buffer >> $bitsLeft) & 0xFF);
                $buffer &= (1 << $bitsLeft) - 1;
            }
        }

        if ($bitsLeft > 0 && ($buffer & ((1 << $bitsLeft) - 1)) !== 0) {
            return null;
        }

        return $out;
    }

    private static function percentEncode(string $text): string
    {
        $out = '';
        $length = strlen($text);
        for ($i = 0; $i < $length; $i++) {
            $ch = $text[$i];
            $ord = ord($ch);
            if (
                ($ord >= 97 && $ord <= 122)
                || ($ord >= 65 && $ord <= 90)
                || ($ord >= 48 && $ord <= 57)
                || str_contains('-._~@', $ch)
            ) {
                $out .= $ch;
            } else {
                $out .= sprintf('%%%02X', $ord);
            }
        }

        return $out;
    }
}
