---
title: Creating a resource
navTitle: Creating a resource
description: Generate a typed Go Resource and deny-by-default policy from a model struct, review excluded sensitive fields, and register it on a Panel.
order: 31
---

You can write a `tinoleaf.Resource[M, U]` constructor by hand or scaffold it from an existing Go model struct in `models/` using `make:tinoleaf-resource`.

## Generating from a Go model {#generating}

Pass `--generate` to parse your model struct in `models/` with `go/ast` and populate table columns, form fields, and validation input structs automatically:

```sh
go run . make:tinoleaf-resource Product --generate
```

The command formats output with `go/format` and opens target files with `O_CREATE|O_EXCL` so existing files are never overwritten:

- `admin/resources/product.go` — `Products()`, `ProductCreateInput`, and `ProductUpdateInput`
- `policies/product.go` — `ProductViewAny`, `ProductView`, `ProductCreate`, `ProductUpdate`, and `ProductDelete`, all returning `auth.Allow(false)`

Without `--generate`, the command writes an empty table and form skeleton so you can add fields manually.

## Automatic sensitive field exclusion {#sensitive-fields}

`--generate` splits Go field names and database column tags into words (both `camelCase` and `snake_case`) and leaves out:

- **Keys, timestamps, and hidden JSON fields:** `ID`, primary keys, `CreatedAt`, `UpdatedAt`, `DeletedAt`, and any field tagged `json:"-"`.
- **Credentials and secrets:** `Password`, `Token`, `Secret`, `APIKey`, `OTP`, `PIN`, `TwoFactorSecret`, `Hash`, `Salt`.
- **Privilege and account status flags:** `IsAdmin`, `Role`, `Permission`, `Scope`, `Verified`, `Locked`, `Banned`, `Suspended`, `Owner`.
- **Balances and personal data:** `Balance`, `Wallet`, `Credit`, `Salary`, `Passport`, `NationalID`, `CCCD`, `CMND`, `Card`, `CVV`, `IBAN`.

Skipped fields and their exclusion reasons are listed in a comment block at the top of `admin/resources/<model>.go`.

## Registering on the panel {#registering}

Pass your resource constructor to `.Resource(..)` on `tinoleaf.NewPanel`:

```go file="admin/panel.go" check="NewPanel,NavigationGroup,Resource"
tinoleaf.NewPanel[models.User]("admin").
	NavigationGroup("Hàng hoá").
	Resource(resources.Products()).
	Resource(resources.Categories())
```

> [!WARNING]
> Within a single panel, Tinoleaf permits **at most one resource per model struct** because relationship titles and `_options` resolve target resources by `reflect.Type` (separate panels in the same app may each register a resource for the same model). Every model referenced via `.Relationship(..)` must also have its resource registered in the same panel, or `tinoleaf.New` returns an error at boot.

:::cards
- resources/authorization | Authorization | Edit the generated `auth.Allow(false)` abilities in `policies/`.
- reference/commands | Console commands | Full Go field-type mapping table and reserved model names.
:::
