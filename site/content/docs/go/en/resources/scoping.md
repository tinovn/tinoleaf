---
title: Row scoping
navTitle: Row scoping
description: Restrict which records each user may see, select in relationships, or write using Resource.Query(ctx, user) and transactional post-write verification in Go.
order: 35
---

`Query: func(ctx context.Context, user *U) *model.Builder[M]` is required on every `tinoleaf.Resource[M, U]` (`nil` stops `laravel.New` at boot). Every read and write in Tinoleaf queries exclusively through this builder.

## Unrestricted vs tenant- or owner-scoped queries {#defining-query}

When every user passing the resource policy may reach all rows (as in `go/examples/shop`), return `model.Query[M]()`:

{{go-snippet:product-access}}

To scope records to a user's branch, tenant, or assigned orders, filter the builder using `user`:

```go check="Resource,Query"
Query: func(_ context.Context, user *models.User) *model.Builder[models.Order] {
	if user.IsAdmin {
		return model.Query[models.Order]()
	}
	return model.Query[models.Order]().WhereEq("staff_id", user.ID)
},
```

## Where `Query(ctx, user)` applies {#where-it-applies}

1. **List page and search (`GET _rows/{slug}`):** pagination, search, filters, and sorting build on top of `Query(ctx, user)`.
2. **Single-record read, edit, update, and delete:** looking up `{key}` filters `Query(ctx, user)` by primary key. Out-of-scope IDs answer `404`, matching nonexistent IDs.
3. **Bulk delete (`POST _action/{slug}/bulk_delete`):** loads all requested keys through `Query(ctx, user)`. If even one ID is outside the scope (or malformed), the entire batch returns `404` without deleting any row.
4. **Dashboard `TableWidget`:** `NewTableWidget` loads records through `resource.Query(ctx, ctx.User)`. (For custom `StatsWidget` closures, query through `resource.Query(ctx, ctx.User)` directly.)
5. **Relationship titles and `_options`:** `belongs_to` column titles, table filter options, and form select options query the **target** resource's `Query(ctx, user)` and require its `CanViewAny`.

## Write-time relationship and post-write scope guards {#write-guards}

- **Relationship value check (`422`):** on `POST` and `PATCH`, any foreign key submitted for a `.Relationship(..)` field must belong to a record visible in the target resource's `Query(ctx, user)` and `CanViewAny`. Submitting an out-of-scope foreign key returns a `422` field error even if `model.Exists` on the underlying table would have matched.
- **Post-write scope rollback (`403`):** `CreateWith` and `UpdateWith` run inside a database transaction. After saving, Tinoleaf checks that the record's primary key still matches `Query(ctx, user)`; if a write moves the record outside the caller's scope, the transaction rolls back and returns `403`.

:::cards
- resources/authorization | Authorization | Pair `Query(ctx, user)` row scoping with the five `auth.Ability` policies.
- widgets/stats-widget | Stats widget | Scope custom dashboard metrics with `resource.Query(ctx, ctx.User)`.
:::
