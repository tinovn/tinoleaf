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

`POST {path}/_profile/password` takes the current password, the new one and its repeat. More than 5 wrong current passwords in 15 minutes answer `429`. Once changed, the session in use gets a new id; the user's other sessions and remember cookies are signed out.

## Two-step sign-in {#two-step-sign-in}

Create its table with a migration:

```go check="CreateTwoFactorTable"
func createTinoleafTwoFactorTable(ctx context.Context) error {
	return tinoleaf.CreateTwoFactorTable(ctx)
}
```

The secret is encrypted with `APP_KEY`; the 8 recovery codes are stored hashed.

- **Turning it on:** the user enters the password, scans the QR code (drawn by the server, no outside service) or types the key into the app, enters the first 6-digit code and saves the 8 recovery codes. Recovery codes show once.
- **Signing in:** for an account with it on, `_login` answers `200 {"two_factor_required": true}` instead of `204` and waits 5 minutes for the code. `POST {path}/_login/2fa` takes a 6-digit code (each time step once) or a recovery code (each code once). 5 wrong tries per account or per IP answer `429`, and the sign-in starts over.
- **Several panels:** one session serves every panel, so when one panel offers two-step sign-in, every panel with the same user type asks for the code.
- **Lost phone:** sign in with a recovery code. With the recovery codes lost too, the server administrator turns it off with `tinoleaf:reset-2fa <email or id>`.

The profile page shows whether the app is linked and how many recovery codes are left; "New recovery codes" replaces all 8.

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
- **`EnvironmentLabel(..)`:** an environment chip on the top bar, 1 to 40 characters, such as "Production" or "Staging".
- **`UserRoles(..)`:** the roles shown in the account menu; an empty string shows none.

## Shop example: the staff table {#shop-example}

Only the shop owner sees the Shop's staff table. "Lock account" requires a reason:

{{go-snippet:staff-lock-action}}

- The Shop's `LoginGuard` refuses accounts with `LockedAt`, and Tinoleaf asks `LoginGuard` on every request, so open sessions are stopped at once.
- After locking, the Shop deletes that account's sessions, so unlocking does not bring old sessions back.
- `CanRun` keeps anyone from locking their own account.
- The table's `Query` keeps its `OR` inside `WhereGroup`: Tinoleaf adds conditions (the record's key, search) with `AND`, so a bare `OR` would find the wrong record.

A public demo shares its accounts with every visitor. The Shop gives both panels (`/admin` and `/warehouse`) the profile page, except when `DEMO_LOGINS` or `WAREHOUSE_DEMO_LOGINS` is set: then the profile page stays off and locking is turned off: one visitor changing the password or turning on a code would lock out the next.
