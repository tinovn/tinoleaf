---
title: Exports and imports (CSV)
navTitle: Exports & imports
groupTitle: CSV export & import
description: Configure CsvExport and CsvImport on Rust tables with mandatory policy closures, UTF-8 BOM for Excel, CSV formula injection protection, and transactional row validation.
order: 60.6
---

Tinoleaf provides table-level CSV export and import builders directly on `Table`:

- **`CsvExport<U>`** (`Table::export_csv(...)`) — adds an **Export CSV** button to the list page header (right before **Create**) and an **Export N selected** button on the bulk selection bar. Exports honor the active `q`, `filter[...]`, `sort`, `dir`, `trashed`, or `ids[]` query and always run through `Resource::query(user)`.
- **`CsvImport<M, U>`** (`Table::import_csv(...)`) — adds an **Import CSV** button that opens a non-backdrop-dismissing dialog with a downloadable `.csv` template, file picker/dropzone, and a scrollable per-row error summary.

## CSV Export (`CsvExport`) {#csv-export}

By default, `CsvExport` exports the exact columns declared on `Table` (fields omitted from the table are never exported).

:::showcase action-export-csv

```rust check="Table,Resource,CsvExport,export_csv,make,filename,max_rows,can_export"
impl Resource for OrderResource {
    fn table(table: Table<Order>) -> Table<Order> {
        table.export_csv(
            CsvExport::<User>::make()
                .filename("don-hang.csv")
                .max_rows(10_000)
                .can_export(OrderPolicy::view_any),
        )
    }
}
```

| Option | Default | `Panel::check()` rule |
| --- | --- | --- |
| `.filename(name)` | `{slug}.csv` | Non-empty, at most 120 chars, no `/`, `\`, `..`, or control characters |
| `.max_rows(n)` | `10_000` | Between `1` and `50_000` rows |
| `.can_export(fn)` | *Required* | Omitting `.can_export(...)` fails panel startup |
| `.on_exported(hook)` | None | The hook's `User` type must match `Resource::User` |

### Recording each export (`on_exported`) {#on-exported}

`.on_exported(hook)` takes an `async fn(&User, ExportReport)`. The hook runs once the file has all its rows and **before** it is sent; when the hook returns an error, the user gets that error and no file. No database transaction is open while the hook runs.

```rust check="CsvExport,ExportReport,make,can_export,on_exported"
async fn record_export(user: &User, report: ExportReport) -> laravel::Result<()> {
    AuditLog::record(user.id, "export", report.rows, report.unmasked).await
}

CsvExport::<User>::make()
    .can_export(OrderPolicy::view_any)
    .on_exported(record_export)
```

| `ExportReport` field | Meaning |
| --- | --- |
| `rows` | Records in the file, without the header line |
| `unmasked` | `true` when the file holds the full values of masked columns; `false` when they are masked or the table masks none |
| `ids` | Keys of the rows the user selected; empty when the whole list is exported |
| `tab`, `search`, `filters`, `rules`, `trashed` | The open tab, search text, filters, advanced filter, and trash state in use |
| `sort` | The real order of the rows: the column the viewer clicked, else the default order of the tab or the table |

`ExportReport` implements `Serialize`, so it can be stored as JSON as it is.

## CSV Import (`CsvImport`) {#csv-import}

`CsvImport` requires an explicit allowlist of accepted columns via `.column(name, label, required)`. Every row is validated through `CreateInput` and scoped relation checks inside a **single database transaction** — if any row fails, the entire upload rolls back and zero records are written.

:::showcase action-import-csv

```rust check="Table,Resource,CsvExport,CsvImport,export_csv,import_csv,make,filename,max_rows,max_kilobytes,can_export,can_import,column"
impl Resource for ProductResource {
    fn table(table: Table<Product>) -> Table<Product> {
        table
            .export_csv(
                CsvExport::<User>::make()
                    .filename("san-pham.csv")
                    .can_export(ProductPolicy::view_any),
            )
            .import_csv(
                CsvImport::<Product, User>::make()
                    .max_rows(1_000)
                    .max_kilobytes(2_048)
                    .can_import(ProductPolicy::create)
                    .column("name", "Tên sản phẩm", true)
                    .column("sku", "SKU", true)
                    .column("category_id", "ID danh mục", true)
                    .column("price", "Giá bán (VND)", true)
                    .column("stock", "Tồn kho", false),
            )
    }
}
```

| Option | Default | `Panel::check()` rule |
| --- | --- | --- |
| `.max_rows(n)` | `1_000` | Between `1` and `50_000` rows |
| `.max_kilobytes(kb)` | `2_048` (2 MB) | Between `1` and `10_240` KB (10 MB) |
| `.can_import(fn)` | *Required* | Omitting `.can_import(...)` fails panel startup |
| `.column(name, label, required)` | *At least 1 column* | Valid field name present in the create form and not in the sensitive-field blocklist |

## Boot-time validation (`Panel::check`) {#boot-checks}

`Panel::check()` refuses to start (`PanelError`) if a CSV configuration violates any safety rule:

1. **Mandatory authorization:** `.can_export(...)` or `.can_import(...)` is missing, or the `User` type does not match `Resource::User`.
2. **Bounded limits:** `max_rows` is outside `1..=50_000` or `max_kilobytes` is outside `1..=10_240`.
3. **Allowlisted, non-sensitive import columns:** `CsvImport` must declare at least one column, names and labels must be unique, every column must exist on the create form (`Resource::form`), and sensitive fields (such as passwords, tokens, secrets, or privilege flags) are rejected.

## HTTP contract and safety {#http-contract}

| Endpoint | Authorization | Success | Errors |
| --- | --- | --- | --- |
| `GET {path}/_export/{resource}` | Panel + `can_view_any` + `can_export` | `200 text/csv; charset=utf-8` (UTF-8 BOM) | `401`, `403`, `404`, `422`, `429` |
| `GET {path}/_import/{resource}/template` | Panel + `can_create` + `can_import` | `200 text/csv; charset=utf-8` (header row) | `401`, `403`, `404` |
| `POST {path}/_import/{resource}` | Panel + `can_create` + `can_import` | `200 CsvImportResult` | `401`, `403`, `404`, `413`, `422`, `429` |

- **Excel-safe UTF-8 BOM:** exports and templates begin with the 3-byte UTF-8 BOM (`EF BB BF`) so Vietnamese diacritics open cleanly in Microsoft Excel.
- **CSV Formula Injection protection:** string cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` (even after leading whitespace, excluding plain numbers) are prefixed with a single quote `'` before RFC 4180 quoting.
- **Whole-file vs per-row errors:** oversized uploads return `413`; whole-file errors return `422 ValidationError` under key `file`; row validation failures return `422 CsvImportFailed` with up to 50 `row_errors` (1-based CSV line numbers starting at 2) and `total_errors` so the dialog shows a compact list plus the remaining count.
- **Same-tab blob download:** the renderer downloads exports via `fetch` in the same tab so `403` and `429` rate-limit errors surface cleanly in a toast instead of leaving a blank tab.

:::cards
- actions/custom-actions | Custom actions | Declare `Action`, `HeaderAction`, and `BulkCustomAction` with mandatory `can_run`.
- tables | Tables overview | Configure columns, filters, accent-insensitive search, and sorting.
- resources/authorization | Authorization | Configure `query(user)`, `can_view_any`, and `can_create`.
:::
