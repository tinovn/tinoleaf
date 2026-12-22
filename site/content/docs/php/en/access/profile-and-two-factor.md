---
title: Profile, two-factor auth, and staff area
navTitle: Profile & two-factor auth
description: Enable the PHP profile page for password changes, TOTP two-factor auth, custom TotpSecretCipher encryption, Tinoleaf::verifyTotp step-up checks, and session management.
order: 93
---

The profile page mounts at `{path}/profile` from the account menu. Signed-in users can change their password, enroll TOTP two-factor authentication, and sign out other devices. Every action that weakens or resets account security re-verifies the current password.

## Enable the profile page {#enable-profile}

{{php-snippet:shop-profile}}

- **`->profile(Profile::make())`:** enables the profile page with password change.
- **`->passwordMinLength(int $n)`:** minimum password length (`8..128`, default `12`; rejects passwords exceeding 72 UTF-8 bytes for bcrypt).
- **`->twoFactor(string $issuer)`:** enables TOTP 2FA; `$issuer` must be `1..60` chars with no `:`.
- **`->sessions()`:** lists and revokes other active sessions (requires `SESSION_DRIVER=database`).

`Panel::check()` rejects out-of-range settings and forbids any resource using the `profile` slug when `profile()` is active.

## Password change {#password-change}

`POST {path}/_profile/password` accepts current password, new password, and confirmation. More than `5` wrong current-password attempts in `15` minutes return `429`. On success, the current session rotates its ID and all other sessions and remember cookies are revoked. Users who forgot their password reset it from the sign-in page when the panel turns on password reset (the "Forgot password" page); the minimum length there is never lower than here.

## Two-factor authentication (TOTP) {#two-factor}

Create the backing table with a migration calling `TinoleafMigrations::createTwoFactorTable()`:

```php file="database/migrations/2026_12_18_000001_create_tinoleaf_two_factor_table.php" check="TinoleafMigrations"
use Illuminate\Database\Migrations\Migration;
use Tinoleaf\Database\TinoleafMigrations;

return new class extends Migration
{
    public function up(): void
    {
        TinoleafMigrations::createTwoFactorTable();
    }

    public function down(): void
    {
        TinoleafMigrations::dropTwoFactorTable();
    }
};
```

TOTP secrets are encrypted with `APP_KEY` (or your custom `TotpSecretCipher`); 8 recovery codes are stored hashed only.

- **Enrollment:** user confirms password, scans the server-rendered QR code (`bacon/bacon-qr-code`, no external service) or enters the secret, verifies a 6-digit code, and saves the 8 one-time recovery codes.
- **Sign-in:** enrolled accounts receive `200 {"two_factor_required": true}` from `_login` with a 5-minute window. `POST {path}/_login/2fa` accepts a single-use 6-digit code or recovery code. Five failures per account or IP return `429` and restart sign-in.
- **Lost device:** sign in with a recovery code, or reset via `php artisan tinoleaf:reset-2fa <email-or-id>`.

## Custom secret encryption (`TotpSecretCipher`) {#custom-cipher}

To encrypt TOTP secrets with an external KMS or Vault instead of `APP_KEY`, implement `Tinoleaf\Contracts\TotpSecretCipher` and register it once in `AppServiceProvider::register()`:

```php file="app/Providers/AppServiceProvider.php" check="Tinoleaf,TotpSecretCipher"
use Tinoleaf\Contracts\TotpSecretCipher;
use Tinoleaf\Tinoleaf;

final class VaultTotpCipher implements TotpSecretCipher
{
    public function encrypt(string $userId, string $secret): string
    {
        return app('vault')->seal('totp', $userId, $secret);
    }

    public function decrypt(string $userId, string $stored): string
    {
        return app('vault')->open('totp', $userId, $stored);
    }
}

// Inside AppServiceProvider::register():
Tinoleaf::useTotpCipher(new VaultTotpCipher());
```

- Any error in `encrypt()` or `decrypt()` fails with `500` — Tinoleaf never falls back to `APP_KEY` or plaintext, and rejects decrypted secrets shorter than 128 bits.

## Step-up verification before sensitive actions (`Tinoleaf::verifyTotp`) {#step-up}

Before a sensitive action (payouts, refunds, bank account changes), prompt for a fresh 6-digit code and call `Tinoleaf::verifyTotp($ctx->user, $data['code'])`:

```php check="Tinoleaf,TotpResult,HeaderAction,TextInput,ActionContext,ActionOutcome"
HeaderAction::make('approve-payouts', 'Approve payouts')
    ->field(TextInput::make('code')->label('Authenticator code')->required())
    ->canRun(static fn (User $user): bool => (bool) $user->is_admin)
    ->handle(static function (ActionContext $ctx, array $data): ActionOutcome {
        $result = Tinoleaf::verifyTotp($ctx->user, (string) $data['code']);
        if ($result === TotpResult::Locked) {
            throw ValidationException::withMessages(['code' => 'Too many failed attempts. Try again in 5 minutes.']);
        }
        if ($result !== TotpResult::Verified) {
            throw ValidationException::withMessages(['code' => 'Invalid or already used authenticator code.']);
        }

        // Execute payouts...
        return ActionOutcome::success('Payouts approved');
    });
```

| `TotpResult` case | Meaning |
| --- | --- |
| `TotpResult::Verified` | Code matched; its time step is marked used. |
| `TotpResult::Invalid` | Wrong, malformed, not 6 digits (recovery codes are not accepted here), or already used. |
| `TotpResult::Locked` | Exceeded 5 failed attempts per account or IP in 5 minutes. |
| `TotpResult::NotEnrolled` | User has not enabled 2FA; your application decides whether to block the action. |

`verifyTotp` shares the 5-attempt / 5-minute limit and time-step replay protection with `_login/2fa`, requires an active panel request (`RequestContext::current()`), and only checks the signed-in user. Inside database transactions, configure `CACHE_STORE=redis` so failed-attempt counters are not rolled back with the transaction.

## Staff area and request context {#staff-area}

```php file="app/Providers/AdminPanelProvider.php" check="Panel"
$panel
    ->staffArea()
    ->environmentLabel('Production')
    ->userRoles(static fn (User $user): string => StaffResource::roleLabel($user->role));
```

- `->staffArea()` displays the **Staff** badge in the top bar and sign-in screen; `->environmentLabel(...)` (`1..40` chars) displays an environment chip; `->userRoles(...)` renders role text in the account menu.
- Inside action handlers or `createRecord`/`updateRecord`/`deleteRecord`, call `Tinoleaf\RequestContext::current()` to inspect `panelId`, `userId`, `userRoles`, `ip`, `port`, and `requestId` for audit logging.

In `php/examples/shop`, `StaffResource::lockAction()` locks an account and immediately deletes its database sessions so `loginGuard` rejects open sessions on the next request:

{{php-snippet:staff-lock-action}}
