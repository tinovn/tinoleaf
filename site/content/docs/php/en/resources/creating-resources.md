---
title: Creating resources
navTitle: Creating resources
description: Generate a Tinoleaf\Resource subclass and deny-by-default Laravel Policy from an Eloquent model with php artisan make:tinoleaf-resource.
order: 31
---

You can author a `Tinoleaf\Resource` subclass by hand or scaffold it from an Eloquent model in `app/Models/` with `php artisan make:tinoleaf-resource`.

## Generate from an Eloquent model {#generate-from-model}

Pass `--generate` to inspect the model's database table and `$casts` and prefill `table()`, `form()`, `rules()`, and a matching Policy:

```sh
php artisan make:tinoleaf-resource Product --generate
```

The command never overwrites existing files and creates:

- `app/Tinoleaf/Admin/Resources/ProductResource.php` — `Tinoleaf\Resource` subclass with `table()`, `form()`, `rules()`, and `query()`
- `app/Policies/ProductPolicy.php` — five methods (`viewAny`, `view`, `create`, `update`, `delete`), plus `restore` and `forceDelete` when the model uses `SoftDeletes`, all returning `false`

Omit `--generate` for an empty skeleton. Pass `--panel=warehouse` to target a panel other than `admin`.

## Sensitive columns skipped automatically {#sensitive-columns}

`--generate` checks both column names and the model's `$hidden` array to omit:

- **Keys, timestamps, and hidden attributes:** primary key (`id`), `created_at`, `updated_at`, `deleted_at`, and anything listed in `$hidden`.
- **Credentials and secrets:** `password`, `remember_token`, `token`, `secret`, `api_key`, `otp`, `pin`, `two_factor_secret`, `recovery_codes`, `hash`, `salt`.
- **Authorization and lock flags:** `is_admin`, `role`, `permission`, `scope`, `email_verified_at`, `is_locked`, `banned_at`, `suspended_at`.
- **Balances and personal identifiers:** `balance`, `wallet`, `credit`, `salary`, `passport`, `national_id`, `cccd`, `cmnd`, `card`, `cvv`, `iban`.

Skipped columns and reasons are recorded in a header comment at the top of the generated resource file.

## Register on a `PanelProvider` {#register-panel}

Register the resource class with `->resource(...)` inside `AdminPanelProvider::panel()`:

```php file="app/Providers/AdminPanelProvider.php" check="Panel"
$panel
    ->navigationGroup('Catalog')
    ->resource(ProductResource::class)
    ->resource(CategoryResource::class);
```

> [!WARNING]
> Within a single panel, each Eloquent model may back **at most one resource** because relationship titles and `_options` look up target resources by model class (separate panels may register separate resources for the same model using `protected static ?string $policy = ...;`). Every model referenced by `->relationship(...)` must be registered in the same panel or `Panel::check()` fails at `boot()`.

:::cards
- resources/authorization | Resource authorization | Open the generated `false` methods in `app/Policies/`.
- reference/commands | Artisan commands | Full column mapping table and options for `make:tinoleaf-resource`.
:::
