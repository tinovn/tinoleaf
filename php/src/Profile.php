<?php

declare(strict_types=1);

namespace Tinoleaf;

/**
 * Configures what the panel's profile page at `{path}/profile` offers: password changes,
 * optional TOTP two-step sign-in, and optional database-backed session listing.
 */
final class Profile
{
    public const int DEFAULT_PASSWORD_MIN_LENGTH = 12;

    public const int MIN_PASSWORD_LENGTH = 8;

    public const int MAX_PASSWORD_LENGTH = 128;

    public const int MAX_PASSWORD_BYTES = 72;

    private int $passwordMinLength = self::DEFAULT_PASSWORD_MIN_LENGTH;

    private ?string $twoFactorIssuer = null;

    private bool $sessions = false;

    private function __construct() {}

    public static function make(): self
    {
        return new self;
    }

    public function passwordMinLength(int $length): self
    {
        $this->passwordMinLength = $length;

        return $this;
    }

    public function twoFactor(string $issuer): self
    {
        $this->twoFactorIssuer = $issuer;

        return $this;
    }

    public function sessions(bool $enabled = true): self
    {
        $this->sessions = $enabled;

        return $this;
    }

    public function getPasswordMinLength(): int
    {
        return $this->passwordMinLength;
    }

    public function getTwoFactorIssuer(): ?string
    {
        return $this->twoFactorIssuer;
    }

    public function hasTwoFactor(): bool
    {
        return $this->twoFactorIssuer !== null && trim($this->twoFactorIssuer) !== '';
    }

    public function hasSessions(): bool
    {
        return $this->sessions;
    }
}
