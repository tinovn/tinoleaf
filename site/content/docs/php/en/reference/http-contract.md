---
title: Schema v1 and HTTP contract
navTitle: HTTP contract
description: Complete endpoint table, query parameters, JSON serialization conventions, and HTTP status codes for Tinoleaf schema v1 in PHP.
order: 122
---

Every Tinoleaf server (PHP, Go, and Rust) emits JSON validated against `schema/v1/tinoleaf.schema.json` (JSON Schema 2020-12) and `schema/v1/http-contract.md`. The prebuilt React renderer (`php/dist/`) talks exclusively to this contract.

## Endpoints under `{path}` {#endpoints}

| Method & URI | Required authorization | Body / query | Success | Errors |
| --- | --- | --- | --- | --- |
| `GET {path}`, `GET {path}/{*rest}` | Public (non-`_` paths) | — | `200` HTML shell (`data-boot`) | `404` (unknown `_` path) |
| `POST {path}/_login`, `POST {path}/_login/2fa` | Public | `LoginRequest` / TOTP code | `204` or `200` (`two_factor_required`) | `422`, `429` (`Retry-After`) |
| `POST {path}/_logout` | Public | — | `204` | — |
| `GET {path}/_me` | Panel (`access` + `loginGuard`) | — | `200 Me` | `401`, `403` |
| `GET {path}/_schema?page=` | Panel + page policy | `""`, `{slug}`, `{slug}/create`, `{slug}/{key}`, `{slug}/{key}/edit`, `profile` | `200 Page` | `401`, `403`, `404` |
| `GET {path}/_rows/{resource}` | Panel + `Policy::viewAny` | `page`, `per_page`, `sort`, `dir`, `q`, `trashed`, `filter[name]` | `200 Rows` | `401`, `403`, `404`, `422` |
| `GET {path}/_infolist/{resource}/{key}` | Panel + `viewAny` + `view` | — | `200 InfolistRecord` | `401`, `403`, `404` |
| `GET {path}/_records/{resource}/{key}` | Panel + `viewAny` + `view` | — | `200 Record` | `401`, `403`, `404` |
| `POST {path}/_records/{resource}` | Panel + `Policy::create` | `RecordInput` | `201 Saved` | `401`, `403`, `404`, `422` |
| `PATCH {path}/_records/{resource}/{key}` | Panel + `Policy::update` | Partial `RecordInput` | `200 Saved` | `401`, `403`, `404`, `422` |
| `DELETE {path}/_records/{resource}/{key}` | Panel + `Policy::delete` | — | `204` | `401`, `403`, `404`, `409` |
| `POST {path}/_action/{resource}/{action}` | Panel + `canRun` / matching Policy | `ActionRequest` / `BulkActionRequest` (1–100 keys) | `200 ActionResult` | `401`, `403`, `404`, `409`, `422` |
| `GET {path}/_options/{resource}/{field}` | Panel + form/filter auth + target `viewAny` | `?q=&record=` | `200 Options` (max 50) | `401`, `403`, `404`, `422` |
| `GET {path}/_search?q=` | Panel (`60` req / min) | `q` (`≤ 100` chars) | `200 GlobalSearchResponse` | `401`, `403`, `422`, `429` |
| `GET {path}/_widgets/{id}` | Panel + `Widget::canView` (+ `viewAny`) | `?range=` | `200` Stats / Table / Chart | `401`, `403`, `404`, `500` |
| `GET/POST {path}/_notifications...` | Panel + owner `(panel_id, user_id)` | `unread_only` | `200` | `401`, `403`, `404`, `422` |
| `GET/POST {path}/_export\|/_import/{resource}` | Panel + `canExport` / `canImport` (`10` req / min) | CSV / multipart | `200` CSV / `CsvImportResult` | `401`, `403`, `413`, `422`, `429` |

## Query parameters for `_rows` and `_options` {#query-params}

- `page`: integer `>= 1` (default `1`).
- `per_page`: `10`, `25`, `50`, or `100` (other values fall back to the table default, `25`).
- `sort` & `dir`: `sort` must match a `->sortable()` column (`422` otherwise); `dir` accepts only `asc` or `desc` (`422` otherwise).
- `q`: trimmed search string, up to `100` Unicode chars (`422` if longer).
- `filter[<name>]`: `<name>` must be a declared filter (`422` otherwise); blank values are ignored; `ternary` accepts only `"true"` or `"false"`.

## JSON serialization conventions (`Tinoleaf\Schema\Json`) {#json-conventions}

- **Default omission and empty maps as `{}`:** `Tinoleaf\Schema\Json` encodes `final readonly class` DTOs under `Tinoleaf\Schema\*`, omits optional properties equal to their defaults (`null`, `false`, `[]`), and always emits `{}` (never `[]`) for empty `#[MapOf(...)]` maps.
- **String keys and scalar encodings:** `_key`, `Record.key`, `Saved.key`, `ids[]`, and `Choice.value` are always `string`; money is `int` in minor units; dates use `YYYY-MM-DD`; datetimes use RFC 3339 with offset; relationship cells emit flat dotted keys `"relation.title"`.

:::cards
- core-concepts | Core concepts | How the three-layer architecture works on `schema/v1`.
- access/security-headers-and-csrf | Security headers and CSRF | CSP, anti-framing headers, and Laravel 13 `XSRF-TOKEN` cookies.
:::
