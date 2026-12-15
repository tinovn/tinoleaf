---
title: Row scoping
navTitle: Row scoping
description: Restrict which records each user may see, select in relationships, or write using Resource::query(user) and transactional post-write verification.
order: 35
---

`Resource::query(user: &Self::User) -> Builder<Self::Model>` defines the exact set of records a signed-in user is allowed to reach. Tinoleaf has no unscoped record lookup path anywhere in the crate.

## Unrestricted vs tenant- or owner-scoped queries {#defining-query}

When every user who passes the resource policy may work with all rows (as in `examples/shop`), return `Model::query()`:

{{snippet:product-access}}

To restrict users to their own branch, store, or assigned records, add a filter condition based on `user`:

```rust check="Resource,query"
fn query(user: &User) -> laravel::db::Builder<Order> {
    if user.is_admin {
        Order::query()
    } else {
        Order::query().filter(Order::staff_id.eq(user.id))
    }
}
```

## Where `query(user)` applies {#where-it-applies}

Every read and write goes through `R::query(user)`:

1. **List page and search (`GET _rows/{slug}`):** pagination, search, filters, and sorting append onto `R::query(user)`.
2. **Single-record read, edit, update, and delete:** looking up `{key}` filters `R::query(user)` by primary key. A record outside the scope returns `404`—identical to a nonexistent ID, preventing key enumeration across scopes.
3. **Bulk delete (`POST _action/{slug}/bulk_delete`):** loads requested IDs through `R::query(user)`. If even one requested ID is outside `query(user)` (or malformed), the entire batch fails with `404` without deleting anything.
4. **Dashboard `TableWidget`:** `TableWidget::<R>::latest` queries `R::query(user)` directly. (For custom `StatsWidget` closures, call `R::query(&ctx.user)` yourself.)
5. **Relationship titles and `_options`:** `belongs_to` column titles, table filter options, and form select options query the **related** resource's `query(user)` and require its `can_view_any(user)`.

## Write-time relationship and post-write scope guards {#write-guards}

Tinoleaf prevents writes from escaping `query(user)` in two ways:

- **Relationship value check (`422`):** on `POST` and `PATCH`, any foreign key submitted for a `.relationship(..)` field must belong to a record the user can list in the target resource (`can_view_any` + target `query(user)`). Passing a valid database ID outside the user's scope fails field validation with `422`, even if `#[validate(exists(..))]` would have passed on the raw table.
- **Post-write scope rollback (`403`):** `create` and `update` run inside a transaction on the model's database connection. After writing, Tinoleaf checks that the saved record's key is still matched by `R::query(user)`. If an edit would move a record to another owner outside the caller's scope, the transaction rolls back and returns `403`.

:::cards
- resources/authorization | Authorization | Pair `query(user)` row scoping with the five `can_*` policy checks.
- widgets/stats-widget | Stats widget | Scope custom dashboard metrics with `R::query(&ctx.user)`.
:::
