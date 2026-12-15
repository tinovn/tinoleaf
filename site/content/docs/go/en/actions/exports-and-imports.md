---
title: Exports and imports (CSV)
navTitle: Exports & imports
groupTitle: CSV export & import
description: Configure NewCSVExport and NewCSVImport on Go tables with mandatory auth abilities, UTF-8 BOM for Excel, CSV formula injection protection, and transactional row validation.
order: 60.6
---

Tinoleaf provides table-level CSV export and import builders directly on `*tinoleaf.Table`:

- **`NewCSVExport[U]`** (`Table.ExportCSV(...)`) — adds an **Export CSV** button to the list page header (right before **Create**) and an **Export N selected** button on the bulk selection bar. Exports honor the active `q`, `filter[...]`, `sort`, `dir`, `trashed`, or `ids[]` query and always run through `Resource.Query(ctx, user)`.
- **`NewCSVImport[M, U]`** (`Table.ImportCSV(...)`) — adds an **Import CSV** button that opens a non-backdrop-dismissing dialog with a downloadable `.csv` template, file picker/dropzone, and a scrollable per-row error summary.

## CSV Export (`NewCSVExport`) {#csv-export}

By default, `NewCSVExport` exports the exact columns declared on `*tinoleaf.Table` (fields omitted from the table are never exported).

:::showcase action-export-csv

```go check="NewTable,ExportCSV,NewCSVExport,Filename,MaxRows,CanExport,Resource,Table"
&tinoleaf.Resource[models.Order, models.User]{
	Slug: "orders",
	Table: func(o *models.Order) *tinoleaf.Table {
		return tinoleaf.NewTable().
			ExportCSV(
				tinoleaf.NewCSVExport[models.User]().
					Filename("don-hang.csv").
					MaxRows(10000).
					CanExport(policies.ViewAnyOrders),
			)
	},
}
```

| Option | Default | Boot-time rule |
| --- | --- | --- |
| `.Filename(name)` | `{slug}.csv` | Non-empty, at most 120 chars, no `/`, `\`, `..`, or control characters |
| `.MaxRows(n)` | `10000` | Between `1` and `50000` rows |
| `.CanExport(ability)` | *Required* | Omitting `CanExport` fails panel startup |

## CSV Import (`NewCSVImport`) {#csv-import}

`NewCSVImport` requires an explicit allowlist of accepted columns via `.Column(name, label, required)`. Every row is validated through the resource's create input and scoped relation checks inside a **single database transaction** — if any row fails, the entire upload rolls back and zero records are written.

:::showcase action-import-csv

```go check="NewTable,ExportCSV,ImportCSV,NewCSVExport,NewCSVImport,Filename,MaxRows,MaxKB,CanExport,CanImport,Column,Resource,Table"
&tinoleaf.Resource[models.Product, models.User]{
	Slug: "products",
	Table: func(p *models.Product) *tinoleaf.Table {
		return tinoleaf.NewTable().
			ExportCSV(
				tinoleaf.NewCSVExport[models.User]().
					Filename("san-pham.csv").
					CanExport(policies.ViewAnyProducts),
			).
			ImportCSV(
				tinoleaf.NewCSVImport[models.Product, models.User]().
					MaxRows(1000).
					MaxKB(2048).
					CanImport(policies.CreateProduct).
					Column("name", "Tên sản phẩm", true).
					Column("sku", "SKU", true).
					Column("category_id", "ID danh mục", true).
					Column("price", "Giá bán (VND)", true).
					Column("stock", "Tồn kho", false),
			)
	},
}
```

| Option | Default | Boot-time rule |
| --- | --- | --- |
| `.MaxRows(n)` | `1000` | Between `1` and `50000` rows |
| `.MaxKB(kb)` | `2048` (2 MB) | Between `1` and `10240` KB (10 MB) |
| `.CanImport(ability)` | *Required* | Omitting `CanImport` fails panel startup |
| `.Column(name, label, required)` | *At least 1 column* | Valid field name present in the create form and not in the sensitive-field blocklist |

## Boot-time validation {#boot-checks}

`(*Panel[U]).check()` refuses to start if a CSV configuration violates any safety rule:

1. **Mandatory abilities and matching types:** `.CanExport(...)` or `.CanImport(...)` is missing, or type parameters `M`, `U` do not match `Resource[M, U]`.
2. **Bounded limits:** `MaxRows` is outside `1..50000` or `MaxKB` is outside `1..10240`.
3. **Allowlisted, non-sensitive import columns:** the resource must declare both `Form` and `Create`; `NewCSVImport` must declare at least one column with unique names and labels; every column must exist on the create form and sensitive fields (such as passwords, tokens, secrets, or privilege flags) are rejected.

## HTTP contract and safety {#http-contract}

| Endpoint | Authorization | Success | Errors |
| --- | --- | --- | --- |
| `GET {path}/_export/{resource}` | Panel + `CanViewAny` + `CanExport` | `200 text/csv; charset=utf-8` (UTF-8 BOM) | `401`, `403`, `404`, `422`, `429` |
| `GET {path}/_import/{resource}/template` | Panel + `CanCreate` + `CanImport` | `200 text/csv; charset=utf-8` (header row) | `401`, `403`, `404` |
| `POST {path}/_import/{resource}` | Panel + `CanCreate` + `CanImport` | `200 CSVImportResult` | `401`, `403`, `404`, `413`, `422`, `429` |

- **Excel-safe UTF-8 BOM:** exports and templates begin with the 3-byte UTF-8 BOM (`EF BB BF`) so Vietnamese diacritics open cleanly in Microsoft Excel.
- **CSV Formula Injection protection:** string cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` (even after leading whitespace, excluding plain numbers) are prefixed with a single quote `'` before RFC 4180 quoting.
- **Whole-file vs per-row errors:** oversized uploads return `413`; whole-file errors return `422 ValidationError` under key `file`; row validation failures return `422 CSVImportFailed` with up to 50 `row_errors` (1-based CSV line numbers starting at 2) and `total_errors` so the dialog shows a compact list plus the remaining count.
- **Same-tab blob download:** the renderer downloads exports via `fetch` in the same tab so `403` and `429` rate-limit errors surface cleanly in a toast instead of leaving a blank tab.

:::cards
- actions/custom-actions | Custom actions | Declare `NewAction`, `NewHeaderAction`, and `NewBulkAction` with mandatory `CanRun`.
- tables | Tables overview | Configure columns, filters, accent-insensitive search, and sorting.
- resources/authorization | Authorization | Configure `Query`, `CanViewAny`, and `CanCreate`.
:::
