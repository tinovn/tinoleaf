---
title: Forgot and reset password
navTitle: Forgot password
description: Turn on "Forgot password?" on the Tinoleaf Rust sign-in page. A one-time link by email that never tells which emails have an account, with rate limits, old sessions signed out and no automatic sign-in.
order: 94
---

With this feature on, the sign-in page gets a "Forgot password?" link. The user types an email and receives a one-time link. Opening it, they set a new password and then sign in as usual, so an account with two-step sign-in still asks for its code. The feature is off by default: while off, both endpoints answer `404` and the sign-in page shows no link.

## Turn on password reset {#turn-on}

Shop builds the setting in its `admin` module:

{{snippet:shop-password-reset}}

and hands it to the panel. Shop's public demo leaves it off, as nobody would receive the email:

```rust check="password_reset,PasswordReset,ttl_minutes,min_password_length,base_url"
Panel::make("admin").password_reset(
    PasswordReset::make()
        .ttl_minutes(30)
        .min_password_length(14)
        .base_url("https://admin.example.com"),
)
```

- **`.ttl_minutes(n)`:** how long a link works, 15 to 120 minutes, 60 by default.
- **`.min_password_length(n)`:** fewest characters of the new password, 8 to 128. Unset, it is the profile page's `password_min_length`, or 12 without a profile. It may not be lower than the profile's.
- **`.base_url(url)`:** the start of the link in the email, an absolute `http://` or `https://` URL without query or `#`. Unset, it is `APP_URL`. The link is **never** built from the request's `Host` or `X-Forwarded-Host` header, so nobody can forge a header to make the emailed link point at their own server.
- **`.send_using(...)`:** sends the link yourself instead of the default email (see below).

The user type must derive `Authenticatable` on a model, as for the framework's `model::Users`: users are found by their email column. At boot, Tinoleaf refuses settings out of range, an `APP_KEY` that is set but shorter than 32 characters, and a resource, page or cluster with the slug `forgot-password` or `reset-password`. With no `APP_KEY` at all the app still boots, so `key:generate` can run on a fresh install; until a key is set, both endpoints answer `500` for every email.

## The email {#the-email}

The default email is plain text in the panel's language, sent in the background through the app's default mailer (`MAIL_MAILER`), so the request does not wait for the provider. It goes to the email the account has, not the one the user typed. On a development machine, `MAIL_MAILER=log` writes the whole email to the log.

To send with your own template or channel, use `send_using`. It gets the user and the absolute link:

```rust check="PasswordReset,send_using"
PasswordReset::make().send_using(|user: User, url: String| async move {
    mail::to(Address::new(user.email.clone())).send_background(
        Message::new()
            .subject("Reset your password")
            .text(format!("Hello {}, open this link to set a new password: {url}", user.name)),
    )
})
```

When it returns an error, Tinoleaf drops the token, logs the error and still answers the same `200`. Keep it quick (queue the sending): a slow send makes an email with an account answer later than one without.

## Flow and protections {#flow-and-protections}

- **Pages:** `{path}/forgot-password` takes the email. `{path}/reset-password?token=…&email=…` reads the token into memory and removes it from the address bar at once, so it does not stay in the browser history.
- **No account disclosure:** `POST {path}/_forgot-password` gives the same `200` for every email: no account, blocked, not allowed into the panel, asked within the last 60 seconds, sent or failed to send.
- **Rate limits:** asking for a link 10 times per 15 minutes per IP and 3 times per 15 minutes per email; resetting 5 times per 15 minutes per IP and per email. Over the limit answers `429` with `Retry-After`.
- **Token:** 32 random bytes. The app's default cache keeps only its HMAC-SHA256 with `APP_KEY`, under `tinoleaf:pwd_reset:{panel_id}:{user_id}`, never the token itself. A new link replaces the user's previous one.
- **Reset:** `POST {path}/_reset-password` compares the token in constant time and checks `access` and `login_guard` again, so an account blocked in the meantime loses its link. Every bad link (wrong, expired, used, for another email or panel) gives one identical `422` on the `token` field.
- **After the reset:** the token is deleted (single use), the new password is hashed with the framework's hasher, `remember_token` changes, and every old session and remember cookie of the user stops working, on every session driver. Tinoleaf does **not** sign the user in: the page goes back to the sign-in page.

> [!WARNING]
> Tokens and counters live in the default cache. With several processes or servers, use a shared cache (`CACHE_STORE=database` or `redis`); an in-memory cache loses links on restart and counts per process.

Every step and error code is in `schema/v1/http-contract.md` §4.

:::cards
- access/sign-in-and-sessions | Sign-in and rate limits | The `_login` flow, per-IP and per-account counters, and `make:tinoleaf-user`.
- access/profile-and-two-factor | Profile and two-step sign-in | Changing the password while signed in, and the minimum length the reset page shares.
- production | Production deployment | `APP_URL`, `trust_proxies` and a shared cache on the server.
:::
