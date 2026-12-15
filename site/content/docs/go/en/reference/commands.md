---
title: Console commands
navTitle: Console commands
description: Reference for tinoleaf:install, make:tinoleaf-resource, and make:tinoleaf-user in Laravel Go, including field mappings and sensitive-field rules.
order: 121
---

Tinoleaf registers two built-in commands in `Package.Register` as soon as `tinoleaf.New()` is added to `laravel.Options.Packages`, and `tinoleaf:install` scaffolds a third command (`make:tinoleaf-user`) into your application. Generated files are opened exclusively (`O_CREATE|O_EXCL`, never overwriting existing files or following dangling symlinks) and formatted in memory via `go/format`.

## `tinoleaf:install` {#install}

```sh
go run . tinoleaf:install --path /admin --lang vi
```

- `--path` (default `/admin`): panel URL prefix (lowercase ASCII letters, digits, `-`, `_`).
- `--lang` (`vi` default, `en`): language of console output and generated code comments.
- Writes `admin/panel.go`, `policies/admin.go`, `commands/make_tinoleaf_user.go` (when `models.User` matches the starter model), and `admin/panel_test.go`, then prints the registration lines to add to `bootstrap/app.go` and `commands/commands.go`.

## `make:tinoleaf-resource` {#make-resource}

```sh
go run . make:tinoleaf-resource Product --generate --lang vi
```

Writes `admin/resources/<model>.go` and `policies/<model>.go` (where all five `auth.Ability` policy functions return `auth.Allow(false)`). With `--generate`, `go/ast` parses `models/` for the struct and maps exported fields as follows:

| Model field type / name | Table column | Form field & validation |
| --- | --- | --- |
| `string` (`Name`, `Title`, `Label`, `Code`, `SKU`, `Email`, `Slug`) | `NewTextColumn` (`.Searchable().Sortable()`) | `NewTextInput` (`unique` added for `sku`, `email`, `code`, `slug`) |
| `string` (`Description`, `Content`, `Body`, `Note`, `Notes`, `Summary`, `Bio`, `Address`, `Details`) | Omitted from table | `NewTextarea` (`MaxLength(10_000)`) |
| Other `string` | `NewTextColumn` | `NewTextInput` (`MaxLength(255)`) |
| Integer (`Price`, `Amount`, `Total`, `*Price`, `*Amount`, `*Total`, `*VND`) | `NewMoneyColumn` | `NewMoneyInput` (`Min(0)`) |
| Other numeric (`int`, `int64`, `float64`…) | `NewNumberColumn` | `NewNumberInput` |
| `bool` | `NewToggleColumn` | `NewToggle` |
| `date.Date` / `time.Time` | `NewDateColumn` | `NewDatePicker` / `NewDateTimePicker` |
| Foreign key with `belongs_to` relation | `NewTextColumn` (`.Relationship(..)`) | `NewSelect` (`.Relationship(..)`, `exists` rule) |

## Sensitive fields never generated {#sensitive-fields}

Field names are split on `_` and camel-case boundaries so compound names like `IsAdmin`, `Superadmin`, `AccessToken`, or `WalletBalance` are excluded automatically:

| Category | Excluded words and tags |
| --- | --- |
| Credentials & secrets | `password`, `passwd`, `pwd`, `pin`, `otp`, `token`, `secret`, `key`, `salt`, `hash`, `encrypted`, `credentials`, `recovery`, `factor`, `apikey`, `authtoken`, `passcode`, `twofactor` |
| Access & account status | `admin`, `superuser`, `superadmin`, `staff`, `role`, `permission`, `scope`, `ability`, `access`, `owner`, `verified`, `locked`, `banned`, `blocked`, `suspended`, `disabled` (plus `active` on `User`) |
| Financial balances | `balance`, `credit`, `wallet`, `points`, `salary`, `payout` |
| Personal identifiers | `ssn`, `national`, `passport`, `iban`, `bank`, `card`, `cvv`, `cvc`, `cccd`, `cmnd` |
| Framework-managed | `id`, primary key, `created_at`, `updated_at`, `deleted_at`, `json:"-"`, unsupported types (maps, slices, custom structs) |

Models whose name (or plural function name) collides with identifiers imported in generated files (`Context`, `Resource`, `Panel`, `Table`, `Form`, `Column`, `Field`, `Builder`, `Rules`, `Sometimes`, `Ability`, `Request`, `Values`) return an error so you write them explicitly by hand.

## `make:tinoleaf-user` {#make-user}

```sh
go run . make:tinoleaf-user
```

Interactive console command scaffolded into `commands/make_tinoleaf_user.go`; prompts for a name, email (`@` required, trimmed), and password (at least 12 characters), then creates a verified administrator record.

:::cards
- resources/creating-resources | Creating a resource | Walkthrough of generating and registering a resource.
- access/sign-in-and-sessions | Sign-in and rate limits | How `policies/admin.go` and `make:tinoleaf-user` work together.
:::
