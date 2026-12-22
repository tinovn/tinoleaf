<?php

declare(strict_types=1);

namespace Tinoleaf;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;

/**
 * "Forgot password?" on the login page of a panel (`Panel::passwordReset`): a one-time link by email that
 * sets a new password, then the user signs in again (two-step sign-in still applies). Off unless set.
 *
 * The link starts with `APP_URL` (or `baseUrl`), never with the request's host, and expires after
 * `ttlMinutes`. By default it goes out as a plain email through the app's mailer, in the panel's language;
 * `sendUsing` sends it another way.
 */
final class PasswordReset
{
    public const int DEFAULT_TTL_MINUTES = 60;

    private int $ttlMinutes = self::DEFAULT_TTL_MINUTES;

    private ?int $minPasswordLength = null;

    private ?string $baseUrl = null;

    /** @var (Closure(Authenticatable, string): void)|null */
    private ?Closure $sendUsing = null;

    private function __construct() {}

    public static function make(): self
    {
        return new self;
    }

    /** How long a link works: 15 to 120 minutes, 60 by default. */
    public function ttlMinutes(int $minutes): self
    {
        $this->ttlMinutes = $minutes;

        return $this;
    }

    /** The shortest new password, 8 to 128; by default the profile page's, or 12 without one. */
    public function minPasswordLength(int $length): self
    {
        $this->minPasswordLength = $length;

        return $this;
    }

    /** Where the link starts instead of `APP_URL`, such as `https://shop.example.com`. */
    public function baseUrl(string $url): self
    {
        $this->baseUrl = $url;

        return $this;
    }

    /**
     * Sends the link instead of the default email, as `fn (Authenticatable $user, string $resetUrl): void`.
     * When it throws, the link is dropped and the error is reported; the answer stays the same.
     *
     * @param  Closure(Authenticatable, string): void  $callback
     */
    public function sendUsing(Closure $callback): self
    {
        $this->sendUsing = $callback;

        return $this;
    }

    public function getTtlMinutes(): int
    {
        return $this->ttlMinutes;
    }

    public function getMinPasswordLength(): ?int
    {
        return $this->minPasswordLength;
    }

    public function getBaseUrl(): ?string
    {
        return $this->baseUrl;
    }

    /** @return (Closure(Authenticatable, string): void)|null */
    public function getSendUsing(): ?Closure
    {
        return $this->sendUsing;
    }

    /** The shortest new password: this setting, else the profile page's, else 12. */
    public function minLength(?Profile $profile): int
    {
        return $this->minPasswordLength ?? $profile?->getPasswordMinLength() ?? Profile::DEFAULT_PASSWORD_MIN_LENGTH;
    }

    /** An absolute http(s) URL with a host, without user info, query, fragment, `\`, space or control characters. */
    public static function validBaseUrl(string $url): bool
    {
        $rest = match (true) {
            str_starts_with($url, 'https://') => substr($url, 8),
            str_starts_with($url, 'http://') => substr($url, 7),
            default => null,
        };
        if ($rest === null) {
            return false;
        }
        $host = explode('/', $rest, 2)[0];

        return $host !== ''
            && ! str_contains($host, '@')
            && strpbrk($url, '?#\\') === false
            && preg_match('/[\s\p{Z}\p{Cc}]/u', $url) === 0;
    }
}
