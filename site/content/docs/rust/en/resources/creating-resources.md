---
title: Creating a resource
navTitle: Creating a resource
description: Generate a typed Rust Resource and deny-by-default policy from a model, review excluded sensitive fields, and register it in a Panel.
order: 31
---

You can write a `Resource` implementation by hand or scaffold it from an existing model file in `src/models/` using `make:tinoleaf-resource`.

## Generating from a model {#generating}

Pass `--generate` to inspect `src/models/<model>.rs` with `syn` and populate columns, form fields, and validation inputs automatically:

```sh
cargo run -- make:tinoleaf-resource Product --generate
```

Without `--generate`, the command writes an empty skeleton whose `create` and `update` methods return `501` with `TODO` markers so you can fill every column and field manually.

The generator writes two files (never overwriting existing ones):

- `src/admin/resources/product.rs` — `ProductResource`, `ProductCreateInput`, and `ProductUpdateInput`
- `src/policies/product.rs` — `ProductPolicy` with all five permissions returning `false`

## Automatic sensitive field exclusion {#sensitive-fields}

To prevent accidental exposure or mass assignment, `--generate` splits field names into words (both `snake_case` and `camelCase`) and omits:

- **Keys and timestamps:** `id`, `#[key]`, `created_at`, `updated_at`, `deleted_at`, and `#[serde(skip)]` fields.
- **Credentials and secrets:** `password`, `token`, `secret`, `api_key`, `otp`, `pin`, `two_factor_secret`, `hash`, `salt`.
- **Privilege and status flags:** `is_admin`, `role`, `permission`, `scope`, `verified`, `locked`, `banned`, `suspended`, `owner`.
- **Balances and personal identifiers:** `balance`, `wallet`, `credit`, `salary`, `passport`, `national_id`, `cccd`, `cmnd`, `card`, `cvv`, `iban`.

Every skipped field and the reason it was excluded are listed in a doc comment at the top of the generated resource file. If a skipped field is required by the model (neither `Option<T>` nor `#[default]`), the generator prints a warning and adds a `TODO` inside `create`.

## Registering in the panel {#registering}

Export the module in `src/admin/resources/mod.rs` and `src/policies/mod.rs`, then register the resource on your `Panel`:

```rust file="src/admin/mod.rs" check="Panel,navigation_group,resource"
Panel::make("admin")
    .navigation_group("Hàng hoá")
    .resource::<resources::ProductResource>()
    .resource::<resources::CategoryResource>()
```

> [!WARNING]
> Within a single panel, Tinoleaf allows **at most one resource per model** because relationship titles and `_options` lookups resolve the target resource by model `TypeId` (separate panels in the same app may each register a resource for the same model). If your resource has a `.relationship(Category::name)` column or field, `CategoryResource` must also be registered in the same panel or `Panel::check` will stop startup.

:::cards
- resources/authorization | Authorization | Open the generated `false` permissions in `src/policies/`.
- reference/commands | Console commands | Full field-type mapping table and reserved model names for `make:tinoleaf-resource`.
:::
