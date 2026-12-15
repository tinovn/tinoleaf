---
title: Quickstart
navTitle: Quickstart
description: Build a complete Products resource in Go with accent-insensitive search, filters, a two-section form, policies, and a feature test.
order: 12
---

This guide builds the `Products` resource from `go/examples/shop`: generating the resource from `models.Product`, registering it on `Panel`, enabling `auth.Ability` permissions, customizing the table, and testing CRUD routes with `tests.New(t)`.

## 1. Generate the resource from your model {#generate}

Run `make:tinoleaf-resource` with `--generate` to parse `models/product.go` and scaffold both the resource and its policy:

```sh
go run . make:tinoleaf-resource Product --generate
```

The command creates `admin/resources/product.go` and `policies/product.go` formatted with `go/format`, then prints the `.Resource(resources.Products())` line to add to `admin/panel.go`. Internal and sensitive fields (keys, timestamps, credentials, role flags, balances, and `json:"-"` fields) are left out and listed at the top of the file.

## 2. Register the resource in the panel {#register}

Register `Products()` (together with `Categories()`, because `Product.CategoryID` references `models.Category`) in `admin/panel.go`:

{{go-snippet:panel}}

## 3. Open permissions in the policy {#allow}

Generated abilities return `auth.Allow(false)` by default so a newly scaffolded resource is closed until you review it. Edit `policies/product.go` to grant access to administrators:

{{go-snippet:product-policy}}

## 4. Shape the table and preview {#shape}

In `admin/resources/product.go`, customize labels, monospace SKU formatting, the generic `Relationship` column, filters, default sort order, and row/bulk actions:

{{go-snippet:product-table}}

:::preview table

## 5. Test the panel endpoints {#test}

Panel endpoints are standard HTTP routes under `/admin`. Use `tests.New(t)` and `client.ActingAs(...)` to verify SKU search, category filtering, duplicate-SKU `422` validation errors, partial `PATCH` updates, and deletion:

{{go-snippet:products-test}}

:::cards
- resources | Resources | Learn every field on `tinoleaf.Resource[M, U]` and `CreateWith` / `UpdateWith`.
- tables | Tables | Configure columns, `sqlitefold` search, chip filters, and pagination.
- forms | Forms | Organize two-column sections, VND money inputs, and `validation.For` rules.
- testing | Testing | Test guest `401`, non-admin `403`, row scoping `404`, and JSON Schema compliance.
:::
