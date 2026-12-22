<?php

declare(strict_types=1);

namespace Tinoleaf\Auth;

use Illuminate\Cache\RateLimiter;
use Normalizer;
use Tinoleaf\Search\Fold;

/**
 * Atomic rate limiters and key normalization for Tinoleaf sign-in, 2FA, and profile verification.
 *
 * Contract rules (schema/v1/http-contract.md §4, docs/quyet-dinh.md §8, §13 M1/M2):
 * - Account keys fold NFKD compatibility forms, strip all nonspacing marks (`\p{Mn}`), fold Vietnamese
 *   letters (`đ` -> `d`), and lower-case so visually or collation-equivalent emails share one counter.
 * - IPv6 addresses are grouped by `/64` prefix; IPv4-mapped IPv6 (`::ffff:a.b.c.d`) unmaps to IPv4.
 * - Attempts are taken atomically via `RateLimiter::increment()` before checking credentials.
 */
final class LoginRateLimiter
{
    public const int LOGIN_IP_MAX = 20;

    public const int LOGIN_IP_DECAY_SECONDS = 900;

    public const int LOGIN_ACCOUNT_IP_MAX = 5;

    public const int LOGIN_ACCOUNT_IP_DECAY_SECONDS = 900;

    public const int LOGIN_ACCOUNT_MAX = 50;

    public const int LOGIN_ACCOUNT_DECAY_SECONDS = 3600;

    public const int TWO_FACTOR_MAX = 5;

    public const int TWO_FACTOR_DECAY_SECONDS = 300;

    public const int CURRENT_PASSWORD_MAX = 5;

    public const int CURRENT_PASSWORD_DECAY_SECONDS = 900;

    public const int FORGOT_PASSWORD_IP_MAX = 10;

    public const int FORGOT_PASSWORD_EMAIL_MAX = 3;

    public const int RESET_PASSWORD_MAX = 5;

    public const int PASSWORD_RESET_DECAY_SECONDS = 900;

    private readonly RateLimiter $limiter;

    public function __construct(?RateLimiter $limiter = null)
    {
        /** @var RateLimiter $resolved */
        $resolved = $limiter ?? app(RateLimiter::class);
        $this->limiter = $resolved;
    }

    /**
     * Normalizes an email into its canonical rate-limit account key (NFKD + strip `\p{Mn}` + Vietnamese fold).
     */
    public static function accountKey(string $email): string
    {
        if (! mb_check_encoding($email, 'UTF-8')) {
            $email = mb_scrub($email, 'UTF-8');
        }

        $normalized = Normalizer::normalize($email, Normalizer::FORM_KD);
        $text = is_string($normalized) ? $normalized : $email;
        $stripped = preg_replace('/\p{Mn}+/u', '', $text) ?? $text;

        return Fold::fold($stripped);
    }

    /**
     * Normalizes a client IP into its rate-limit bucket: canonical IPv4, or `/64` prefix for IPv6.
     */
    public static function ipKey(string $ip): string
    {
        if ($ip === '' || str_contains($ip, '%')) {
            return $ip;
        }

        $packed = @inet_pton($ip);
        if ($packed === false) {
            return $ip;
        }

        if (strlen($packed) === 16 && str_starts_with($packed, "\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\xff\xff")) {
            $packed = substr($packed, 12, 4);
        }

        if (strlen($packed) === 4) {
            $v4 = inet_ntop($packed);

            return $v4 !== false ? $v4 : $ip;
        }

        /** @var array{1: int, 2: int, 3: int, 4: int}|false $words */
        $words = unpack('n4', substr($packed, 0, 8));
        if ($words === false) {
            return $ip;
        }

        return sprintf('%x:%x:%x:%x::/64', $words[1], $words[2], $words[3], $words[4]);
    }

    public static function loginIpCounter(string $panelId, string $ip): string
    {
        return sprintf('tinoleaf:%s:login:ip:%s', $panelId, self::ipKey($ip));
    }

    public static function loginAccountIpCounter(string $panelId, string $email, string $ip): string
    {
        return sprintf('tinoleaf:%s:login:account-ip:%s|%s', $panelId, self::accountKey($email), self::ipKey($ip));
    }

    public static function loginAccountCounter(string $panelId, string $email): string
    {
        return sprintf('tinoleaf:%s:login:account:%s', $panelId, self::accountKey($email));
    }

    public static function twoFactorIpCounter(string $panelId, string $ip): string
    {
        return sprintf('tinoleaf:%s:2fa:ip:%s', $panelId, self::ipKey($ip));
    }

    public static function twoFactorAccountCounter(string $panelId, string $userId): string
    {
        return sprintf('tinoleaf:%s:2fa:account:%s', $panelId, $userId);
    }

    public static function currentPasswordCounter(string $panelId, string $userId): string
    {
        return sprintf('tinoleaf:%s:profile:password:%s', $panelId, $userId);
    }

    public static function twoFactorConfirmCounter(string $panelId, string $userId): string
    {
        return sprintf('tinoleaf:%s:2fa:confirm:%s', $panelId, $userId);
    }

    /**
     * Atomically takes one attempt across all 3 login tiers before checking credentials.
     * Returns `null` when allowed, or `Retry-After` seconds (>= 1) when any tier is exceeded.
     */
    public function attemptLogin(string $panelId, string $email, string $ip): ?int
    {
        $tiers = [
            [self::loginIpCounter($panelId, $ip), self::LOGIN_IP_MAX, self::LOGIN_IP_DECAY_SECONDS],
            [self::loginAccountIpCounter($panelId, $email, $ip), self::LOGIN_ACCOUNT_IP_MAX, self::LOGIN_ACCOUNT_IP_DECAY_SECONDS],
            [self::loginAccountCounter($panelId, $email), self::LOGIN_ACCOUNT_MAX, self::LOGIN_ACCOUNT_DECAY_SECONDS],
        ];

        foreach ($tiers as [$key, $maxAttempts, $decaySeconds]) {
            $retryAfter = $this->take($key, $maxAttempts, $decaySeconds);
            if ($retryAfter !== null) {
                return $retryAfter;
            }
        }

        return null;
    }

    /**
     * Clears the two account-scoped login counters after a valid password + access check (keeping the IP counter).
     */
    public function clearLoginAccount(string $panelId, string $email, string $ip): void
    {
        $this->limiter->clear(self::loginAccountIpCounter($panelId, $email, $ip));
        $this->limiter->clear(self::loginAccountCounter($panelId, $email));
    }

    /**
     * Atomically takes one attempt across the IP and account 2FA counters (shared by `_login/2fa` and `verifyTotp`).
     */
    public function attemptTwoFactor(string $panelId, string $userId, string $ip): ?int
    {
        foreach ([
            self::twoFactorIpCounter($panelId, $ip),
            self::twoFactorAccountCounter($panelId, $userId),
        ] as $key) {
            $retryAfter = $this->take($key, self::TWO_FACTOR_MAX, self::TWO_FACTOR_DECAY_SECONDS);
            if ($retryAfter !== null) {
                return $retryAfter;
            }
        }

        return null;
    }

    public function clearTwoFactorAccount(string $panelId, string $userId): void
    {
        $this->limiter->clear(self::twoFactorAccountCounter($panelId, $userId));
    }

    public function attemptCurrentPassword(string $panelId, string $userId): ?int
    {
        return $this->take(
            self::currentPasswordCounter($panelId, $userId),
            self::CURRENT_PASSWORD_MAX,
            self::CURRENT_PASSWORD_DECAY_SECONDS,
        );
    }

    public function clearCurrentPassword(string $panelId, string $userId): void
    {
        $this->limiter->clear(self::currentPasswordCounter($panelId, $userId));
    }

    public function attemptTwoFactorConfirm(string $panelId, string $userId): ?int
    {
        return $this->take(
            self::twoFactorConfirmCounter($panelId, $userId),
            self::TWO_FACTOR_MAX,
            self::TWO_FACTOR_DECAY_SECONDS,
        );
    }

    public function clearTwoFactorConfirm(string $panelId, string $userId): void
    {
        $this->limiter->clear(self::twoFactorConfirmCounter($panelId, $userId));
    }

    public static function forgotPasswordIpCounter(string $panelId, string $ip): string
    {
        return sprintf('tinoleaf:%s:pwd_forgot:ip:%s', $panelId, self::ipKey($ip));
    }

    public static function forgotPasswordEmailCounter(string $panelId, string $email): string
    {
        return sprintf('tinoleaf:%s:pwd_forgot:email:%s', $panelId, self::accountKey($email));
    }

    public static function resetPasswordIpCounter(string $panelId, string $ip): string
    {
        return sprintf('tinoleaf:%s:pwd_reset:ip:%s', $panelId, self::ipKey($ip));
    }

    public static function resetPasswordEmailCounter(string $panelId, string $email): string
    {
        return sprintf('tinoleaf:%s:pwd_reset:email:%s', $panelId, self::accountKey($email));
    }

    /**
     * Takes one `_forgot-password` attempt for the IP (10 per 15 minutes), then for the email (3 per 15
     * minutes), whether or not the email has an account.
     */
    public function attemptForgotPassword(string $panelId, string $email, string $ip): ?int
    {
        return $this->take(self::forgotPasswordIpCounter($panelId, $ip), self::FORGOT_PASSWORD_IP_MAX, self::PASSWORD_RESET_DECAY_SECONDS)
            ?? $this->take(self::forgotPasswordEmailCounter($panelId, $email), self::FORGOT_PASSWORD_EMAIL_MAX, self::PASSWORD_RESET_DECAY_SECONDS);
    }

    /**
     * Takes one `_reset-password` attempt for the IP and for the email (5 each per 15 minutes) before the token
     * is checked, so parallel guesses cannot all pass.
     */
    public function attemptResetPassword(string $panelId, string $email, string $ip): ?int
    {
        return $this->take(self::resetPasswordIpCounter($panelId, $ip), self::RESET_PASSWORD_MAX, self::PASSWORD_RESET_DECAY_SECONDS)
            ?? $this->take(self::resetPasswordEmailCounter($panelId, $email), self::RESET_PASSWORD_MAX, self::PASSWORD_RESET_DECAY_SECONDS);
    }

    public function clearResetPasswordEmail(string $panelId, string $email): void
    {
        $this->limiter->clear(self::resetPasswordEmailCounter($panelId, $email));
    }

    private function take(string $key, int $maxAttempts, int $decaySeconds): ?int
    {
        $hits = $this->limiter->increment($key, $decaySeconds);
        if ($hits > $maxAttempts) {
            return max(1, $this->limiter->availableIn($key));
        }

        return null;
    }
}
