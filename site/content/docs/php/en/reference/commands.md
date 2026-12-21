---
title: Artisan commands
navTitle: Artisan commands
description: Detailed reference for all six Tinoleaf PHP Artisan commands (tinoleaf:install, make:tinoleaf-resource, make:tinoleaf-user, tinoleaf:check, tinoleaf:reset-2fa, tinoleaf:prune-uploads).
order: 121
---

`TinoleafServiceProvider` registers Tinoleaf's Artisan commands automatically when running in the CLI. Generator commands never overwrite existing files.

## `php artisan tinoleaf:install` {#install}

```sh
php artisan tinoleaf:install --path=/admin --lang=en
```

- `--id` (default `admin`): unique panel identifier.
- `--path` (default `/admin`): panel URL prefix (ASCII lowercase, digits, `-`, `_`).
- `--lang` (default `vi`, or `en`): language for generated comments and CLI prompts.
- Scaffolds `app/Providers/AdminPanelProvider.php`, `app/Policies/AdminPanelPolicy.php`, and `tests/Feature/Tinoleaf/AdminPanelTest.php`, and prints the entry for `bootstrap/providers.php`.

## `php artisan make:tinoleaf-resource` {#make-resource}

```sh
php artisan make:tinoleaf-resource Product --generate --lang=en --panel=admin
```

Scaffolds `app/Tinoleaf/Admin/Resources/<Model>Resource.php` and `app/Policies/<Model>Policy.php` (every generated Policy method returns `false`). With `--generate`, it inspects the model's table schema and `$casts`:

| Column type / name | Table column | Form field & `Validator` rules |
| --- | --- | --- |
| Strings (`name`, `title`, `label`, `code`, `sku`, `email`, `slug`) | `TextColumn` (`searchable()->sortable()`) | `TextInput` (adds `Rule::unique` for `sku`, `email`, `code`, `slug`) |
| Long text (`description`, `content`, `body`, `note`, `notes`, `summary`, `bio`, `address`, `details`) | Omitted from table | `Textarea` (`max:10000`) |
| Other strings | `TextColumn` | `TextInput` (`max:255`) |
| Integer money (`price`, `amount`, `total`, `*_price`, `*_amount`, `*_total`, `*_vnd`) | `MoneyColumn` | `MoneyInput` (`min:0`) |
| Other numbers (`integer`, `decimal`, `float`) | `NumberColumn` | `NumberInput` |
| `boolean` | `ToggleColumn` | `Toggle` |
| `date` / `datetime` | `DateColumn` | `DatePicker` / `DateTimePicker` |
| Foreign key `*_id` with `BelongsTo` relation | `TextColumn::make(...)->relationship(...)` | `Select::make(...)->relationship(...)` + `Rule::exists` |

When the model uses `SoftDeletes`, `--generate` also adds `restoreAction()`, `forceDeleteAction()`, `bulkRestoreAction()`, `bulkForceDeleteAction()`, and deny-by-default `restore()` / `forceDelete()` Policy methods.

## Sensitive columns always skipped {#sensitive-columns}

| Category | Skipped keywords & columns |
| --- | --- |
| Credentials & secrets | `password`, `passwd`, `pwd`, `pin`, `otp`, `token`, `secret`, `key`, `salt`, `hash`, `encrypted`, `credentials`, `recovery`, `factor`, `api_key`, `auth_token`, `passcode`, `two_factor` |
| Permissions & account state | `admin`, `superuser`, `superadmin`, `staff`, `role`, `permission`, `scope`, `ability`, `access`, `owner`, `verified`, `locked`, `banned`, `blocked`, `suspended`, `disabled` |
| Account balances | `balance`, `credit`, `wallet`, `points`, `salary`, `payout` |
| Personal & payment IDs | `ssn`, `national`, `passport`, `iban`, `bank`, `card`, `cvv`, `cvc`, `cccd`, `cmnd` |
| Framework-managed columns | `id`, primary key, `created_at`, `updated_at`, `deleted_at`, any attribute in `$hidden` |

## `php artisan make:tinoleaf-user` {#make-user}

```sh
php artisan make:tinoleaf-user
```

Interactively prompts for name, valid email, and a password of at least 12 characters, hashes it with `Hash::make()`, sets `is_admin = true` and `email_verified_at`, and creates the admin user.

## `php artisan tinoleaf:check` {#check}

```sh
php artisan tinoleaf:check
```

Runs `Tinoleaf::check()` across all registered `PanelProvider` classes **and** queries the live database schema to verify every declared column string in `table()`, `form()`, `infolist()`, `globallySearchableColumns()`, and `relations()`. Exits non-zero on failure — ideal for CI/CD.

## `php artisan tinoleaf:reset-2fa` and `php artisan tinoleaf:prune-uploads` {#operations}

```sh
# Disable TOTP 2FA for a user who lost both device and recovery codes:
php artisan tinoleaf:reset-2fa admin@example.com

# Remove expired staged upload files not attached to any record:
php artisan tinoleaf:prune-uploads
```

:::cards
- resources/creating-resources | Creating resources | Generation workflow and `PanelProvider` registration.
- panels/boot-checks | Boot checks | Complete checklist of `Panel::check()` and `php artisan tinoleaf:check`.
:::
