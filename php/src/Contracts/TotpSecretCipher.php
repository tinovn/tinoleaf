<?php

declare(strict_types=1);

namespace Tinoleaf\Contracts;

/**
 * Application-level cipher for TOTP secrets stored in `tinoleaf_two_factor`.
 *
 * Registered once via `Tinoleaf::useTotpCipher(...)`. Errors thrown by `encrypt()` or `decrypt()`
 * fail the request without falling back to `APP_KEY` or plaintext.
 */
interface TotpSecretCipher
{
    public function encrypt(string $userId, string $secret): string;

    public function decrypt(string $userId, string $stored): string;
}
