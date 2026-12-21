---
title: Core concepts
navTitle: Overview
sectionTitle: Core concepts
description: Understand how Tinoleaf PHP separates Eloquent and Policy declarations, the JSON schema v1 contract, and the prebuilt React renderer.
order: 20
---

Tinoleaf for PHP follows the exact same three-layer architecture and language-neutral contract (`schema/v1/tinoleaf.schema.json`) as the Rust and Go editions. Your Laravel 13 server enforces authorization, scopes Eloquent queries, and emits JSON; the prebuilt React bundle (`php/dist/`) handles all rendering.

## Three layers, one contract {#three-layers}

| Layer | Location | Responsibility |
| --- | --- | --- |
| Application declarations | Your Laravel app (`app/Providers/`, `app/Tinoleaf/`, `app/Policies/`, `app/Models/`) | Declares `PanelProvider`, `Tinoleaf\Resource`, `rules()`, Laravel Policy classes, and `Resource::query($user)` |
| Tinoleaf PHP package | `tinovn/tinoleaf` (`php/src/`) | Registers panel routes, applies security middleware, runs `Panel::check()`, checks policies before `Validator`, and emits JSON `schema/v1` |
| Prebuilt React renderer | `php/dist/` served at `/vendor/tinoleaf/{file}` | Byte-identical to Rust and Go; renders the light and dark Tino Design System v2 interface |

## Request lifecycle and security check order {#request-lifecycle}

Every panel route mounts under `{path}` with `PanelAccess`, Laravel CSRF validation, and strict security headers:

1. **Panel gate:** unauthenticated guests receive `401`; signed-in users who fail `access(...)` or `loginGuard(...)` receive `403` on every request — locking an account immediately blocks open sessions and remember cookies.
2. **Resource lookup and resource-level policy:** Tinoleaf resolves the resource by `$slug` and checks `Policy::viewAny($user)` or `Policy::create($user)` before parsing query parameters, filters, or payloads.
3. **Row scoping (`Resource::query($user)`):** list rows, single-record reads, edits, bulk actions, custom actions, relations, global search, table widgets, and `_options` all read exclusively through `Resource::query($user)`. Out-of-scope records return `404`.
4. **Record-level authorization before validation:** `Policy::view($user, $record)`, `Policy::update($user, $record)`, or `Policy::delete($user, $record)` always runs **before** `Validator` checks `rules()`. Unauthorized users receive `403`, never `422`.
5. **Strict projection and mass-assignment safety:** `_rows` and `_records` emit only declared columns/fields plus `_key` and `_can`; writes filter inputs to declared form fields validated by `rules()` and verify inside the transaction that the saved record remains inside `Resource::query($user)`.

## Two-tier configuration verification {#two-tier-checks}

- **At `boot()` (`Panel::check()`):** runs without touching the database. Verifies `php/dist/BUILD.txt` matches `Tinoleaf::SCHEMA_VERSION`, rejects `CACHE_STORE=null`, requires `access(...)` on every `Panel` and a 5-method Policy on every `Resource`, and validates slugs, relationships, pagination bounds, and upload rules.
- **Via `php artisan tinoleaf:check`:** connects to your database and verifies every string column name in `table()`, `form()`, `infolist()`, `globallySearchableColumns()`, and `relations()` against the real Eloquent table schema.

:::cards
- core-concepts/localization-and-money | Localization and money | Vietnamese-first defaults, integer VND money, and the `Asia/Ho_Chi_Minh` timezone.
- guides/databases-and-search | Databases and search | How `Tinoleaf\Search\Fold` and `SqliteFold` fold Vietnamese accents across three databases.
- reference/http-contract | Schema v1 and HTTP contract | Full JSON endpoint, status code, and security header reference.
:::
