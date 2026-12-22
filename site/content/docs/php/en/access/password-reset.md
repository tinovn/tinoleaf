---
title: Forgot and reset password
navTitle: Forgot password
description: Turn on "Forgot password?" on the Tinoleaf PHP sign-in page. A one-time link by email that never tells which emails have an account, with rate limits, old sessions signed out and no automatic sign-in.
order: 94
---

With this feature on, the sign-in page gets a "Forgot password?" link. The user types an email and receives a one-time link. Opening it, they set a new password and then sign in as usual, so an account with two-step sign-in still asks for its code. The feature is off by default: while off, both endpoints answer `404` and the sign-in page shows no link.

## Turn on password reset {#turn-on}

Shop turns it on in `AdminPanelProvider`, except on the public demo, as nobody would receive the email:

{{php-snippet:shop-password-reset}}

Every option:

```php check="PasswordReset,passwordReset,ttlMinutes,minPasswordLength,baseUrl"
use Tinoleaf\PasswordReset;

$panel->passwordReset(
    PasswordReset::make()
        ->ttlMinutes(30)
        ->minPasswordLength(14)
        ->baseUrl('https://admin.example.com'),
);
```

- **`->ttlMinutes(int $n)`:** how long a link works, 15 to 120 minutes, 60 by default.
- **`->minPasswordLength(int $n)`:** fewest characters of the new password, 8 to 128. Unset, it is the profile page's `passwordMinLength`, or 12 without a profile. It may not be lower than the profile's.
- **`->baseUrl(string $url)`:** the start of the link in the email, an absolute `http://` or `https://` URL without query or `#`. Unset, it is `config('app.url')` (`APP_URL`). The link is **never** built from the request's `Host` or `X-Forwarded-Host` header, so nobody can forge a header to make the emailed link point at their own server.
- **`->sendUsing(Closure $callback)`:** sends the link yourself instead of the default email (see below).

Users are found through the panel guard's user provider by the `email` column, and must be Eloquent models to store the new password. `Panel::check()` refuses settings out of range, an `APP_KEY` that is set but shorter than 32 characters, and a resource, page or cluster with the slug `forgot-password` or `reset-password`. With no `APP_KEY` at all the app still boots, so `key:generate` can run on a fresh install.

## The email {#the-email}

The default email is the plain-text Mailable `Tinoleaf\Auth\PasswordResetMail` in the panel's language, sent with `defer()` after the answer through the default mailer (`MAIL_MAILER`), so the request does not wait for the provider. It goes to the email the account has, not the one the user typed. On a development machine, `MAIL_MAILER=log` writes the whole email to `storage/logs/laravel.log`. In tests, `Mail::fake()` records it.

To send with your own template or channel, use `sendUsing`. It gets the user and the absolute link:

```php check="PasswordReset,sendUsing"
use Tinoleaf\PasswordReset;

PasswordReset::make()->sendUsing(function (User $user, string $url): void {
    $user->notify(new ResetPasswordLink($url));
});
```

When it throws, Tinoleaf drops the token, reports the error with `report()` and still answers the same `200`. Keep it quick (a notification or mail that implements `ShouldQueue`): a slow send makes an email with an account answer later than one without.

## Flow and protections {#flow-and-protections}

- **Pages:** `{path}/forgot-password` takes the email. `{path}/reset-password?token=…&email=…` reads the token into memory and removes it from the address bar at once, so it does not stay in the browser history.
- **No account disclosure:** `POST {path}/_forgot-password` gives the same `200` for every email: no account, blocked, not allowed into the panel, asked within the last 60 seconds, sent or failed to send.
- **Rate limits:** asking for a link 10 times per 15 minutes per IP and 3 times per 15 minutes per email; resetting 5 times per 15 minutes per IP and per email. Over the limit answers `429` with `Retry-After`.
- **Token:** 32 random bytes. The app's default cache keeps only its HMAC-SHA256 with `APP_KEY`, under `tinoleaf:pwd_reset:{panel_id}:{user_id}`, never the token itself. A new link replaces the user's previous one.
- **Reset:** `POST {path}/_reset-password` compares the token with `hash_equals` and checks `access` and `loginGuard` again, so an account blocked in the meantime loses its link. Every bad link (wrong, expired, used, for another email or panel) gives one identical `422` on the `token` field.
- **After the reset:** the token is deleted (single use; `Cache::add` stops two requests at once), the new password is hashed with `Hash::make`, and `remember_token` changes, so every old remember cookie stops working. Tinoleaf does **not** sign the user in: the page goes back to the sign-in page.
- **Old sessions:** with `SESSION_DRIVER=database` (as in Shop), every session of the user in the sessions table is deleted. With another driver, sessions open on other devices last until they expire.

> [!WARNING]
> Tokens and counters live in the default cache. With several processes or servers, use a shared cache (`CACHE_STORE=database` or `redis`); the `array` cache loses links after every request.

Every step and error code is in `schema/v1/http-contract.md` §4.

:::cards
- access/sign-in-and-sessions | Sign-in and rate limits | The `_login` flow, per-IP and per-account counters, and `make:tinoleaf-user`.
- access/profile-and-two-factor | Profile and two-step sign-in | Changing the password while signed in, and the minimum length the reset page shares.
- production | Production deployment | `APP_URL`, `TrustProxies` and a shared cache on PHP-FPM servers.
:::
