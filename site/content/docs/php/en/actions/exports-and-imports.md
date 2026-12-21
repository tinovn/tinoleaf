---
title: Exports and imports (CSV)
navTitle: Exports & imports
groupTitle: CSV export & import
description: Configure CsvExport and CsvImport on PHP tables with mandatory authorization callbacks, UTF-8 BOM for Excel, CSV formula injection protection, and transactional row validation.
order: 60.6
---

Tinoleaf provides table-level CSV export and import builders directly on `Table`:

- **`CsvExport`** (`Table::exportCsv(...)`) — adds an **Export CSV** button to the list page header (right before **Create**) and an **Export N selected** button on the bulk selection bar. Exports honor the active `q`, `filter[...]`, `sort`, `dir`, `trashed`, or `ids[]` query and always run through `Resource::query($user)`.
- **`CsvImport`** (`Table::importCsv(...)`) — adds an **Import CSV** button that opens a non-backdrop-dismissing dialog with a downloadable `.csv` template, file picker/dropzone, and a scrollable per-row error summary.

## CSV Export (`CsvExport`) {#csv-export}

`CsvExport` exports the exact columns declared on `Table` (fields omitted from the table are never exported).

:::showcase action-export-csv

```php check="Table,exportCsv,CsvExport,filename,maxRows,canExport"
public static function table(Table $table): Table
{
    return $table->exportCsv(
        CsvExport::make()
            ->filename('don-hang.csv')
            ->maxRows(10000)
            ->canExport([OrderPolicy::class, 'viewAny']),
    );
}
```

| Option | Default | Boot-time rule |
| --- | --- | --- |
| `->filename($name)` | `{slug}.csv` | Non-empty, at most 120 chars, no `/`, `\`, `..`, or control characters |
| `->maxRows($n)` | `10000` | Between `1` and `50000` rows |
| `->canExport($cb)` | *Required* | Omitting `canExport` fails `Panel::check()` |

## CSV Import (`CsvImport`) {#csv-import}

`CsvImport` requires an explicit allowlist of accepted columns via `->column($name, $label, $required = false)`. Every row is validated through `Resource::createRules()`, `mutateFormDataBeforeCreate()`, scoped relation checks, and `createRecord()` inside a **single `DB::transaction`** — if any row fails, the entire upload rolls back and zero records are written.

:::showcase action-import-csv

```php check="Table,exportCsv,importCsv,CsvExport,CsvImport,filename,maxRows,maxKb,canExport,canImport,column"
public static function table(Table $table): Table
{
    return $table
        ->exportCsv(
            CsvExport::make()
                ->filename('san-pham.csv')
                ->canExport([ProductPolicy::class, 'viewAny']),
        )
        ->importCsv(
            CsvImport::make()
                ->maxRows(1000)
                ->maxKb(2048)
                ->canImport([ProductPolicy::class, 'create'])
                ->column('name', 'Product name', true)
                ->column('sku', 'SKU', true)
                ->column('category_id', 'Category ID', true)
                ->column('price', 'Price (VND)', true)
                ->column('stock', 'Stock', false),
        );
}
```

| Option | Default | Boot-time rule |
| --- | --- | --- |
| `->maxRows($n)` | `1000` | Between `1` and `50000` rows |
| `->maxKb($kb)` | `2048` (2 MB) | Between `1` and `10240` KB (10 MB) |
| `->canImport($cb)` | *Required* | Omitting `canImport` fails `Panel::check()` |
| `->column($name, $label, $required)` | *At least 1 column* | Valid field name present in the create form and not in the sensitive-field blocklist |

## Boot-time validation {#boot-checks}

`Panel::check()` refuses to start if a CSV configuration violates any safety rule:

1. **Mandatory authorization:** `->canExport(...)` or `->canImport(...)` is missing.
2. **Bounded limits:** `maxRows` is outside `1..50000` or `maxKb` is outside `1..10240`.
3. **Allowlisted, non-sensitive import columns:** the resource must declare `form()`; `CsvImport` must declare at least one column with unique names and labels; every column must exist on the create form and sensitive fields (such as passwords, tokens, secrets, or privilege flags) are rejected.

## HTTP contract and safety {#http-contract}

| Endpoint | Authorization | Success | Errors |
| --- | --- | --- | --- |
| `GET {path}/_export/{resource}` | Panel + `Policy::viewAny` + `canExport` | `200 text/csv; charset=utf-8` (UTF-8 BOM) | `401`, `403`, `404`, `422`, `429` |
| `GET {path}/_import/{resource}/template` | Panel + `Policy::create` + `canImport` | `200 text/csv; charset=utf-8` (header row) | `401`, `403`, `404` |
| `POST {path}/_import/{resource}` | Panel + `Policy::create` + `canImport` | `200 CsvImportResult` | `401`, `403`, `404`, `413`, `422`, `429` |

- **Excel-safe UTF-8 BOM:** exports and templates begin with the 3-byte UTF-8 BOM (`EF BB BF`) so Vietnamese diacritics open cleanly in Microsoft Excel.
- **CSV Formula Injection protection:** string cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` (even after leading whitespace, excluding plain numbers) are prefixed with a single quote `'` before RFC 4180 quoting.
- **Whole-file vs per-row errors:** oversized uploads return `413`; whole-file errors return `422 ValidationError` under key `file`; row validation failures return `422 CsvImportFailed` with up to 50 `row_errors` (1-based CSV line numbers starting at 2) and `total_errors` so the dialog shows a compact list plus the remaining count.
- **Same-tab blob download:** the renderer downloads exports via `fetch` in the same tab so `403` and `429` rate-limit errors surface cleanly in a toast instead of leaving a blank tab.

:::cards
- actions/custom-actions | Custom actions | Declare `Action`, `HeaderAction`, and `BulkAction` with mandatory `canRun`.
- tables | Tables overview | Configure columns, filters, accent-insensitive search, and sorting.
- resources/authorization | Authorization | Configure `Resource::query($user)`, `Policy::viewAny`, and `Policy::create`.
:::
