---
title: Profile, two-step sign-in and staff area
navTitle: Profile and two-step sign-in
description: Turn on the Tinoleaf Go profile page to change passwords, turn on two-step sign-in with an authenticator app, see and sign out signed-in sessions, plus the staff area frame with roles in the account menu.
order: 93
---

The profile page lives at `{path}/profile`, opened from the account menu. Users change their own password, turn on two-step sign-in with an app on their phone and sign out their other devices. Every request that weakens or resets the account's security asks for the current password again.

## Turn on the profile page {#turn-on-the-profile-page}

{{go-snippet:shop-profile}}

- **`Panel.Profile(tinoleaf.NewProfile())`:** adds the profile page with the password change. The user type must be a model whose key is its auth id.
- **`.PasswordMinLength(n)`:** minimum length of a new password, 8 to 128 characters, 12 by default. Passwords over 72 bytes are refused (accented letters take 2 to 3 bytes).
- **`.TwoFactor(issuer)`:** turns on two-step sign-in; `issuer` is the name the authenticator app shows, 1 to 60 characters, without `:`.
- **`.Sessions()`:** lists signed-in sessions. Shown only when the app keeps sessions in its database (`SESSION_DRIVER=database`).

At boot, Tinoleaf refuses a wrong configuration (a length out of range, an empty `issuer`) and a resource with the slug `profile` on a panel with a profile page.

## Change the password {#change-the-password}

`POST {path}/_profile/password` takes the current password, the new one and its repeat. More than 5 wrong current passwords in 15 minutes answer `429`. Once changed, the session in use gets a new id; the user's other sessions and remember cookies are signed out. Users who forgot their password reset it from the sign-in page when the panel turns on password reset (the "Forgot password" page); the minimum length there is never lower than here.

## Two-step sign-in {#two-step-sign-in}

Create its table with a migration:

```go check="CreateTwoFactorTable"
func createTinoleafTwoFactorTable(ctx context.Context) error {
	return tinoleaf.CreateTwoFactorTable(ctx)
}
```

The secret is encrypted with `APP_KEY`, or with the application's own cipher (see below); the 8 recovery codes are stored hashed.

- **Turning it on:** the user enters the password, scans the QR code (drawn by the server, no outside service) or types the key into the app, enters the first 6-digit code and saves the 8 recovery codes. Recovery codes show once.
- **Signing in:** for an account with it on, `_login` answers `200 {"two_factor_required": true}` instead of `204` and waits 5 minutes for the code. `POST {path}/_login/2fa` takes a 6-digit code (each time step once) or a recovery code (each code once). 5 wrong tries per account or per IP answer `429`, and the sign-in starts over.
- **Several panels:** one session serves every panel, so when one panel offers two-step sign-in, every panel with the same user type asks for the code.
- **Lost phone:** sign in with a recovery code. With the recovery codes lost too, the server administrator turns it off with `tinoleaf:reset-2fa <email or id>`.

The profile page shows whether the app is linked and how many recovery codes are left; "New recovery codes" replaces all 8.

## Encrypt the secrets with your own key {#totp-cipher}

By default each user's TOTP secret is encrypted with `APP_KEY`. An application that keeps secrets under its own key, a KMS or Vault registers a `TOTPSecretCipher` once on the package. It applies to every panel, since one user keeps one secret whichever panel they sign in to:

```go check="TOTPSecretCipher,Encrypt,Decrypt,TOTPCipher,New"
type vaultCipher struct{}

func (vaultCipher) Encrypt(ctx context.Context, userID, secret string) (string, error) {
	return vault.Seal(ctx, "totp", userID, secret)
}

func (vaultCipher) Decrypt(ctx context.Context, userID, stored string) (string, error) {
	return vault.Open(ctx, "totp", userID, stored)
}

// bootstrap/app.go
Packages: []laravel.Package{tinoleaf.New(admin.Panel()).TOTPCipher(vaultCipher{})},
```

- **When it runs:** `Encrypt` when a user sets up two-step sign-in, before anything is stored; `Decrypt` each time a code is checked (sign-in, confirming the setup, step-up). `userID` is the user's `AuthIdentifier()`: bind the stored value to it (as associated data, say) so a row copied to another user does not open.
- **Fails closed:** an error from either method fails that request with `500`. The setup stores nothing, the sign-in code is refused and its time step stays unused. Tinoleaf never falls back to `APP_KEY` or to the plain secret, refuses a cipher that hands back the secret itself, and refuses a decrypted secret shorter than 128 bits.
- **Without a cipher:** nothing changes. Secrets stay under `APP_KEY`; no data migration.
- **Adding a cipher later:** rows stored before are still under `APP_KEY`. The new cipher must open them too (for example with `crypt.DecryptString` for values without its own prefix), or those users turn two-step sign-in on again after `tinoleaf:reset-2fa`.

## Step-up verification {#step-up}

Before a sensitive action (a payout, a refund, new bank details), ask the signed-in user for a fresh code from the app and check it with `tinoleaf.VerifyTOTP`:

```go check="VerifyTOTP,TOTPVerified,TOTPLocked,NewHeaderActionWithInput,NewInputText,Field,CanRun,Handle,ActionContext,ActionOutcome,ActionSuccess"
type approveInput struct {
	Code string `json:"code"`
}

tinoleaf.NewHeaderActionWithInput[approveInput, User]("approve-payouts", "Approve payouts").
	Field(tinoleaf.NewInputText("code", "Authenticator code").Required()).
	CanRun(isAdmin).
	Handle(func(ctx tinoleaf.ActionContext[User], in approveInput) (tinoleaf.ActionOutcome, error) {
		result, err := tinoleaf.VerifyTOTP(ctx, ctx.User, in.Code)
		if err != nil {
			return tinoleaf.ActionOutcome{}, err
		}
		switch result {
		case tinoleaf.TOTPVerified:
		case tinoleaf.TOTPLocked:
			return tinoleaf.ActionOutcome{}, codeError("Too many codes. Try again in 5 minutes.")
		default:
			return tinoleaf.ActionOutcome{}, codeError("The code is wrong or was already used.")
		}
		// ... approve the payouts
		return tinoleaf.ActionSuccess("Payouts approved"), nil
	})
```

| Answer | Meaning |
|---|---|
| `TOTPVerified` | The code is right; its time step is now used. |
| `TOTPInvalid` | Wrong, malformed, not 6 digits (recovery codes are not taken here), or already used. It is the zero value. |
| `TOTPLocked` | Too many codes tried for this account or from this IP address in the last 5 minutes. |
| `TOTPNotEnrolled` | The user has not turned two-step sign-in on; the application decides whether that blocks the action. |

- **One state with the sign-in:** a time step used at step-up is refused at sign-in, and the other way round. Codes tried at step-up count against the same limits as the panel's `_login/2fa` (5 per account and per IP address in 5 minutes), so wrong codes at step-up also lock the sign-in and wrong codes at sign-in lock step-up. A right code clears the account's count.
- **Only with the context of a panel request:** pass the `ActionContext`, or the context of `Create`, `Update`, `Delete` or `BeforeReorder`. The limits belong to that panel and that request's IP address (the request context on the Custom actions page). With any other context (a command, a queued job) it returns an error.
- **Only for the signed-in user:** `VerifyTOTP` checks the code of the user signed in to that request; another account is an error, so one admin cannot spend or lock another admin's codes. For two-person approval, each person confirms with their own code in their own request.
- **An error is not an answer:** a database or cache failure, or a failing `TOTPSecretCipher`, returns an error; treat it as "not verified". The secret never leaves Tinoleaf.
- **Transactions:** custom actions and write hooks run in a database transaction that a failing handler rolls back. The count of codes tried lives in the cache: with `CACHE_STORE=database` it would roll back too, so `VerifyTOTP` refuses that store inside a transaction with an error (use `redis`, or `memory` for a single process). The time step a right code used is marked used again when the request ends, so the code stays used even after a rollback.

## Signed-in sessions {#signed-in-sessions}

The sessions table shows each session's device (browser and system), IP and last activity, and marks the current one. The server never sends a session id out. "Sign out other sessions" asks for the password, then signs out every other session and remember cookie of the user.

## Staff area {#staff-area}

```go check="NewPanel,StaffArea,EnvironmentLabel,UserRoles"
tinoleaf.NewPanel[models.User]("admin").
	StaffArea().
	EnvironmentLabel("Production").
	UserRoles(func(u *models.User) string { return resources.RoleLabel(u.Role) })
```

- **`StaffArea()`:** the staff area frame, with a staff badge on the top bar and the sign-in page.
- **`EnvironmentLabel(..)`:** an environment chip on the top bar (or inside the account menu when `.CompactTopbar()` is enabled, while remaining in the `< 768 px` sidebar drawer), 1 to 40 characters, such as "Production" or "Staging".
- **`UserRoles(..)`:** the roles shown in the account menu; an empty string shows none.

## Shop example: the staff table {#shop-example}

Only the shop owner sees the Shop's staff table. "Lock account" requires a reason:

{{go-snippet:staff-lock-action}}

- The Shop's `LoginGuard` refuses accounts with `LockedAt`, and Tinoleaf asks `LoginGuard` on every request, so open sessions are stopped at once.
- After locking, the Shop deletes that account's sessions, so unlocking does not bring old sessions back.
- `CanRun` keeps anyone from locking their own account.
- The table's `Query` keeps its `OR` inside `WhereGroup`: Tinoleaf adds conditions (the record's key, search) with `AND`, so a bare `OR` would find the wrong record.

A public demo shares its accounts with every visitor. The Shop gives both panels (`/admin` and `/warehouse`) the profile page, except when `DEMO_LOGINS` or `WAREHOUSE_DEMO_LOGINS` is set: then the profile page stays off and locking is turned off: one visitor changing the password or turning on a code would lock out the next.
