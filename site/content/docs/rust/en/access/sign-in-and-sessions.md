---
title: Sign-in and rate limits
navTitle: Sign-in and rate limits
description: Understand Tinoleaf's built-in Rust sign-in flow, three-tier atomic rate limits, uniform 422 responses, session rotation, and make:tinoleaf-user.
order: 91
---

Tinoleaf ships its own sign-in screen (drawn directly from `data-boot` without opening `_schema` to guests) backed by `POST {path}/_login` and `POST {path}/_logout`.

## Exact `_login` execution order {#login-order}

`POST {path}/_login` processes credentials in six strict steps:

1. **Trim email:** leading and trailing whitespace is trimmed; user lookup preserves the typed case while rate-limit keys lowercase the email. (Missing email or password returns field-level `422` without consuming an attempt.)
2. **Three atomic rate limits before password hashing:** Tinoleaf acquires attempts atomically via `laravel::rate_limit::attempt` **before** running password verification so parallel requests cannot bypass limits:
   - **Per IP:** `20` attempts per `15` minutes (IPv6 grouped by `/64` prefix). `Panel::login_ip_limit(n)` changes the `20`.
   - **Per email + IP:** `5` attempts per `15` minutes—matching Laravel's starter kits so an attacker elsewhere who knows an admin's email cannot easily lock that admin out from their own IP.
   - **Per email across all IPs:** `50` attempts per `60` minutes to bound distributed credential stuffing.
   - A browser this account has signed in from before is counted by itself instead of by email: see [Known browsers](#known-browsers).
   Exceeding any bucket returns `429` with `Retry-After` without checking the password.
3. **Stateless password verification:** checks credentials with `Auth::validate` without opening or mutating a session.
4. **Panel gates:** evaluates `access(user)` and `login_guard(user)`.
5. **Uniform `422` on any failure:** wrong email, wrong password, or denied `access`/`login_guard` all return the exact same `422` message without calling `logout()`—so an existing storefront customer session in the same browser is never logged out by mistake.
6. **Session rotation on success:** rotates the session ID, sets the remember cookie only when `remember: true` was requested, clears the two email-keyed rate-limit buckets, and answers `204`.

> [!WARNING]
> Rate-limit counters live in your application's default cache store. Configure `trust_proxies` behind a reverse proxy so every visitor does not share `127.0.0.1`, and use a shared cache store (`database` or `redis`) when running multiple application processes.

## Known browsers {#known-browsers}

Limits by account stop guessing, but on their own they also let anyone who knows an email use its attempts up and keep its owner out: a colleague behind the same office address needs five tries. So a finished sign-in sends the browser a cookie, `tinoleaf_{panel}_known`, and later attempts from that browser have their own count.

| | A browser the account has signed in from | Any other browser |
| --- | --- | --- |
| Wrong passwords | `10` per `15` minutes, for this browser and account | `5` per `15` minutes per email + IP, and `50` per `60` minutes per email |
| Wrong codes | `10` per `15` minutes, for this browser and account | `5` per `5` minutes per account |
| Limit per IP | Applies | Applies |

- **The cookie signs no one in.** It only chooses the counter. Signing out leaves it in place.
- **It tells nothing about an account.** It comes only with a finished sign-in, never with a refusal or while a code is awaited, and it is encrypted, `HttpOnly`, and `SameSite=Lax`.
- **It holds the last five accounts for 180 days.** A sixth replaces the oldest.
- **Never add it to `EncryptCookies::except`.** Anyone could then write one and get past the limits by account.

Available in the Rust version. Go and PHP count every browser by account.

## Creating administrators with `make:tinoleaf-user` {#make-user}

When `User` matches the starter model, `tinoleaf:install` generates `src/console/make_tinoleaf_user.rs`:

```sh
cargo run -- make:tinoleaf-user
```

The command trims the email, requires `@`, enforces a minimum password length of 12 characters, sets `is_admin: true` and `email_verified_at: laravel::now()`, and hashes the password via your model.

## Checking sign-ins with another service {#sign-in-provider}

When accounts live elsewhere, such as a company directory or an older system, pass a `SignInProvider<U>` to `Panel::sign_in`. It answers the password instead of the stored hash; Tinoleaf keeps the rest. Available in the Rust version since `0.4`.

```rust check="Panel,SignInProvider,SignIn,SignInRequest,Password,sign_in,login_ip_limit,password,two_factor,signed_out,TwoFactor,Refused"
struct Directory;

impl SignInProvider<User> for Directory {
    async fn password(&self, email: &str, password: &Password, request: &SignInRequest) -> laravel::Result<SignIn<User>> {
        match directory::check(email, password.as_str()).await? {
            Answer::Token(token) => {
                request.session()?.put("directory.token", &token);
                Ok(SignIn::User(User::from_directory(email).await?))
            }
            Answer::NeedsCode(ticket) => Ok(SignIn::TwoFactor(json!({ "ticket": ticket }))),
            Answer::Locked => Ok(SignIn::Refused(Some("This account is locked.".to_owned()))),
            Answer::Wrong => Ok(SignIn::Refused(None)),
        }
    }
}

Panel::make("admin")
    .access(AdminPolicy::view_panel)
    .sign_in(Directory)
    .login_ip_limit(60)
```

| Method | When it runs | Default |
| --- | --- | --- |
| `password(email, password, request)` | After the attempt limits of step 2 | Required |
| `two_factor(pending, code, request)` | For the code typed after `SignIn::TwoFactor(pending)`, within 5 minutes of the password | Refuses every code |
| `signed_out(user, request)` | At sign-out, while the session still holds its data | Does nothing |

- **Answers:** `SignIn::User(user)` signs in; `SignIn::TwoFactor(pending)` asks for a code and keeps `pending` in the session; `SignIn::Refused(None)` shows the usual message and `Refused(Some(text))` shows yours.
- **What the provider cannot skip:** the attempt limits, the new session ID, `access`, and `login_guard`. A locked user stays out even when the provider accepts.
- **Session and cookies:** what you put in `request.session()` survives the new session ID. `request.with_cookie(..)` and `request.without_cookie(..)` add cookies to the answer. A refused or failed sign-in undoes the session writes and sends no cookie.
- **Remember me** is hidden and ignored, because its cookie would sign users in again without asking the provider. "Remember me" cookies issued before you added the provider still work: change every user's `remember_token` when you switch.
- **Errors:** an `Err` answers `500` and its message goes to the log, so never put a password, a code, or `pending` in it. An error in `signed_out` is logged and the user is signed out all the same.
- **Not together with `Profile::two_factor(..)`** on any panel of the same user type: the app does not start, because a provider sign-in would skip that code. A second panel of the same user type without the provider still accepts the stored password.

> [!NOTE]
> `login_ip_limit` also caps the code step per address. That cap was `5` per `5` minutes before `0.4`, so six people behind one office address could block each other. The cap of `5` codes per `5` minutes per account stays for browsers the account has not signed in from.

:::cards
- access/password-reset | Forgot password | A one-time reset link by email that never tells which emails have an account, with rate limits.
- access/security-headers-and-csrf | Security headers and CSRF | Inspect the CSP, framing headers, and CSRF rules protecting panel sessions.
- production | Production | Configure `trust_proxies` and shared `CACHE_STORE` in production.
:::
