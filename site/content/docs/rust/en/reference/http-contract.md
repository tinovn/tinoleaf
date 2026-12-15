---
title: Schema v1 and HTTP contract
navTitle: HTTP contract
description: Complete endpoint, query parameter, JSON serialization, and status-code specification for Tinoleaf schema v1.
order: 122
---

Every Tinoleaf server emits JSON conforming to `schema/v1/tinoleaf.schema.json` (JSON Schema 2020-12) and follows `schema/v1/http-contract.md`. The embedded React renderer speaks only this contract and does not know whether the server is written in Rust or Go.

## All panel endpoints under `{path}` {#endpoints}

| Method & URI | Gate | Request body / query | Success | Errors |
| --- | --- | --- | --- | --- |
| `GET {path}`, `GET {path}/{*rest}` | Public (non-`_` paths) | — | `200` HTML boot shell (`data-boot`) | `404` (unknown `_` path) |
| `POST {path}/_login` | Public | `LoginRequest` (`email`, `password`, `remember`) | `204` | `422`, `429` (`Retry-After`) |
| `POST {path}/_logout` | Public | — | `204` | — |
| `GET {path}/_me` | Panel (`access` + `login_guard`) | — | `200 Me` | `401`, `403` |
| `GET {path}/_schema?page=` | Panel + page policy | `""`, `{slug}`, `{slug}/create`, `{slug}/{key}/edit` | `200 Page` | `401`, `403`, `404` |
| `GET {path}/_rows/{resource}` | Panel + `view_any` | `page`, `per_page`, `sort`, `dir`, `q`, `filter[name]` | `200 Rows` | `401`, `403`, `404`, `422` |
| `GET {path}/_records/{resource}/{key}` | Panel + `view_any` + `view` | — | `200 Record` | `401`, `403`, `404` |
| `POST {path}/_records/{resource}` | Panel + `create` | `RecordInput` | `201 Saved` | `401`, `403`, `404`, `422` |
| `PATCH {path}/_records/{resource}/{key}` | Panel + `update` | Partial `RecordInput` | `200 Saved` | `401`, `403`, `404`, `422` |
| `DELETE {path}/_records/{resource}/{key}` | Panel + `delete` | — | `204` | `401`, `403`, `404` |
| `POST {path}/_action/{resource}/bulk_delete` | Panel + `view_any` + per-row `delete` | `BulkActionRequest` (`ids`: 1–100 keys) | `200 ActionResult` | `401`, `403`, `404`, `422` |
| `GET {path}/_options/{resource}/{field}` | Panel + field/filter gate + target `view_any` | `?q=&record=` | `200 Options` (up to 50) | `401`, `403`, `404`, `422` |
| `GET {path}/_widgets/{id}` | Panel + widget `can_view` (+ `view_any`) | — | `200 StatsData` / `TableWidgetData` | `401`, `403`, `404`, `500` |

## Query parameters on `_rows` and `_options` {#query-parameters}

- `page`: integer `>= 1` (default `1`).
- `per_page`: `10`, `25`, `50`, or `100` (other values clamp to the table's configured default, `25`).
- `sort` & `dir`: `sort` must name a `.sortable()` column (`422` otherwise); `dir` must be `asc` or `desc` (`422` otherwise).
- `q`: trimmed search string up to `100` Unicode characters (`422` when longer).
- `filter[<name>]`: `<name>` must match a declared filter (`422` otherwise); empty values are ignored; `ternary` accepts `"true"` or `"false"`.

## JSON serialization conventions {#json-conventions}

- **Tagged nodes and omitted defaults:** UTF-8 `snake_case` keys; union nodes carry `"type"`; optional fields, `false` flags, and optional empty arrays are omitted rather than serialized as `null`.
- **String keys and scalar cells:** every primary/foreign key in `_key`, `Record.key`, `Saved.key`, `ids[]`, and `Choice.value` is a string; money is an exact integer in the smallest currency unit; dates use `YYYY-MM-DD`; datetimes use RFC 3339 with time-zone offset; relationship cells flatten as `"relation.title"`.

:::cards
- core-concepts | Core concepts | See how the three-part architecture uses `schema/v1`.
- access/security-headers-and-csrf | Security headers and CSRF | Review CSP, framing headers, and CSRF `X-XSRF-TOKEN` rules.
:::
