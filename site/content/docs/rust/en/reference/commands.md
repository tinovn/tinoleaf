---
title: Console commands
navTitle: Console commands
description: Reference for tinoleaf:install, make:tinoleaf-resource, and make:tinoleaf-user in Rust, including field mappings and sensitive-field rules.
order: 121
---

Tinoleaf discovers two built-in commands as soon as `TinoleafServiceProvider::<React>::new()` is registered, and `tinoleaf:install` scaffolds a third command (`make:tinoleaf-user`) into your application. Generated files are opened with `create_new` (never overwriting existing files) and formatted in memory via `rustfmt`.

## `tinoleaf:install` {#install}

```sh
cargo run -- tinoleaf:install --path /admin --lang vi
```

- `--path` (default `/admin`): panel URL prefix (lowercase ASCII letters, digits, `-`, `_`).
- `--lang` (`vi` default, `en`): language of console output and generated code comments.
- Writes `src/admin/mod.rs`, `src/admin/resources/mod.rs`, `src/policies/admin.rs`, `src/policies/mod.rs`, `src/console/make_tinoleaf_user.rs` (when `User` matches the starter model), and `tests/admin_panel.rs`.

## `make:tinoleaf-resource` {#make-resource}

```sh
cargo run -- make:tinoleaf-resource Product --generate --lang vi
```

Writes `src/admin/resources/<model>.rs` and `src/policies/<model>.rs` (where all five policy functions return `false`). With `--generate`, `syn` parses `src/models/<model>.rs` and maps model fields as follows:

| Model field type / name | Table column | Form field & validation |
| --- | --- | --- |
| `String` (`name`, `title`, `label`, `code`, `sku`, `email`, `slug`) | `TextColumn` (`.searchable().sortable()`) | `TextInput` (`unique` added for `sku`, `email`, `code`, `slug`) |
| `String` (`description`, `content`, `body`, `note`, `notes`, `summary`, `bio`, `address`, `details`) | Omitted from table | `Textarea` (`max_length(10_000)`) |
| Other `String` | `TextColumn` | `TextInput` (`max_length(255)`) |
| Integer (`price`, `amount`, `total`, `*_price`, `*_amount`, `*_total`, `*_vnd`) | `MoneyColumn` | `MoneyInput` (`min_value(0)`) |
| Other numeric (`i32`, `i64`, `f64`…) | `NumberColumn` | `NumberInput` |
| `bool` | `ToggleColumn` | `Toggle` |
| `civil::Date` / `Timestamp` | `DateColumn` | `DatePicker` / `DateTimePicker` |
| Foreign key with `#[belongs_to]` | `TextColumn` (`.relationship(..)`) | `Select` (`.relationship(..)`, `exists(..)`) |

## Sensitive fields never generated {#sensitive-fields}

Field names are split on `_` and camel-case boundaries so compound names like `isAdmin`, `superadmin`, `accessToken`, or `wallet_balance` are excluded automatically:

| Category | Excluded words and attributes |
| --- | --- |
| Credentials & secrets | `password`, `passwd`, `pwd`, `pin`, `otp`, `token`, `secret`, `key`, `salt`, `hash`, `encrypted`, `credentials`, `recovery`, `factor`, `apikey`, `authtoken`, `passcode`, `twofactor` |
| Access & account status | `admin`, `superuser`, `superadmin`, `staff`, `role`, `permission`, `scope`, `ability`, `access`, `owner`, `verified`, `locked`, `banned`, `blocked`, `suspended`, `disabled` (plus `active` on `User`) |
| Financial balances | `balance`, `credit`, `wallet`, `points`, `salary`, `payout` |
| Personal identifiers | `ssn`, `national`, `passport`, `iban`, `bank`, `card`, `cvv`, `cvc`, `cccd`, `cmnd` |
| Framework-managed | `id`, `#[key]`, `created_at`, `updated_at`, `deleted_at`, `#[serde(skip)]`, unsupported types (enums, `usize`, `Json`) |

Models whose name collides with identifiers imported in generated files (`Panel`, `Resource`, `Table`, `Form`, `Section`, `Admin`, `Builder`, `Sometimes`, or any `tinoleaf::prelude` name) exit with status `1` so you write them explicitly by hand.

## `make:tinoleaf-user` {#make-user}

```sh
cargo run -- make:tinoleaf-user
```

Interactive console command scaffolded into `src/console/make_tinoleaf_user.rs`; prompts for a name, email (`@` required, trimmed), and password (at least 12 characters), then creates a verified administrator record.

:::cards
- resources/creating-resources | Creating a resource | Walkthrough of generating and registering a resource.
- access/sign-in-and-sessions | Sign-in and rate limits | How `AdminPolicy` and `make:tinoleaf-user` work together.
:::
