---
title: Databases and search
navTitle: Databases & search
description: Run Tinoleaf PHP on SQLite, PostgreSQL, or MySQL with automatic accent-insensitive Vietnamese search via Tinoleaf\Search\Fold and SqliteFold, plus indexing guidance.
order: 96
---

`Tinoleaf\Search\Search` detects the active Eloquent connection driver automatically (`sqlite`, `pgsql`, `mysql`, or `mariadb`). Every search surface — list tables (`_rows`), relationship pickers (`_options`), relation manager tables (`_relations`), filtered CSV exports (`_export`), and global search (`_search`) — matches Vietnamese text regardless of accents, `đ`/`Đ`, letter case, or NFC/NFD normalization with zero resource changes.

## `.env` configuration and automatic `SqliteFold` registration {#drivers}

`TinoleafServiceProvider::boot()` automatically calls `SqliteFold::listen($events, $db)` to register the deterministic `tinoleaf_fold()` SQLite function on open and new SQLite connections. Simply set `DB_CONNECTION` in `.env`:

```dotenv file=".env (PostgreSQL)"
DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=shop
DB_USERNAME=postgres
```

```dotenv file=".env (MySQL / MariaDB)"
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=shop
DB_USERNAME=root
```

## Using `Tinoleaf\Search\` directly {#api-search}

You can reuse the same folding and search helpers anywhere in your Laravel app:

```php check="Fold,Search,SqliteFold"
use Tinoleaf\Search\Fold;
use Tinoleaf\Search\Search;

$folded = Fold::fold('Bánh mì Đắk Lắk'); // 'banh mi dak lak'
$pattern = Fold::contains('100% SKU_01'); // '%100\% sku\_01%'

Search::apply(Product::query(), 'products', ['name', 'sku'], 'banh mi');
```

## Generated SQL per database dialect {#sql-per-dialect}

Across all three engines, `Fold::fold()` strips combining marks (`U+0300..U+036F`), folds all 134 Vietnamese letters (including `đ`/`Đ`) to lowercase ASCII, and `Fold::contains()` escapes `\`, `%`, and `_` with `\` before binding.

| Database | SQL emitted by `Tinoleaf\Search\Search` | Quoting & `LIKE` escape |
| --- | --- | --- |
| **SQLite** | `tinoleaf_fold("table"."column") like ? escape '\'` (falls back to nested `replace()` if `SqliteFold` is not registered) | Double quotes `"table"."column"`; `escape '\'` |
| **PostgreSQL** | `translate(lower(cast("table"."column" as text)), '<from>', '<to>') like ? escape '\'` | Double quotes `"table"."column"`; `escape '\'`; no extension needed |
| **MySQL / MariaDB** | Nested `replace()` over ``lower(cast(`table`.`column` as char))`` + `like ? escape '\\'` | Backticks `` `table`.`column` ``; `'\\'` represents one literal `\` |

## Indexing large tables {#indexing}

Tinoleaf always applies indexed predicates first — `Resource::query($user)`, active filters, and `deleted_at IS NULL` — before accent-folded `LIKE` clauses. When a `->belongsTo(..)` column enables `->searchable()` or `->sortable()`, Tinoleaf executes a scoped subquery against the target table (`fk IN (SELECT ...)` for search and a `NULLS LAST` scalar subquery for sorting): index the foreign-key column on the main table (such as `orders.customer_id`, `products.category_id`) and add indexes on the target title column matching the generated expression.

### Order of large tables: empty cells come last {#order-index}

Sorted from largest to smallest, empty cells come last on every database. MySQL and SQLite do that with a plain `DESC`. PostgreSQL puts NULL first, so for a column the table lets be NULL Tinoleaf sends `DESC NULLS LAST` with the key as a tie-breaker. An index serves that order only when it is declared the same way:

```sql
CREATE INDEX orders_due_on_idx ON orders (due_on DESC NULLS LAST, id DESC);
```

Columns that are never NULL keep a plain `DESC`, which an ordinary index on `(created_at, id)` serves. From smallest to largest nothing changes: PostgreSQL shows empty cells last, MySQL and SQLite first.

### PostgreSQL: `GIN` expression index with `pg_trgm` {#postgres-index}

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX products_name_folded_trgm_idx
ON "products"
USING gin (
  translate(
    lower(cast("name" as text)),
    U&'àáạảãâầấậẩẫăằắặẳẵÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴèéẹẻẽêềếệểễÈÉẸẺẼÊỀẾỆỂỄìíịỉĩÌÍỊỈĨòóọỏõôồốộổỗơờớợởỡÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠùúụủũưừứựửữÙÚỤỦŨƯỪỨỰỬỮỳýỵỷỹỲÝỴỶỸđĐ\0300\0301\0302\0303\0306\0309\031B\0323',
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeiiiiiiiiiioooooooooooooooooooooooooooooooooouuuuuuuuuuuuuuuuuuuuuuyyyyyyyyyydd'
  ) gin_trgm_ops
);
```

### MySQL / MariaDB: stored generated column and index {#mysql-index}

```sql
ALTER TABLE `products`
  ADD COLUMN `name_folded` VARCHAR(255)
  GENERATED ALWAYS AS (
    replace(replace(lower(cast(`name` as char)), 'đ', 'd'), 'Đ', 'd')
  ) STORED,
  ADD INDEX `products_name_folded_idx` (`name_folded`),
  ADD FULLTEXT INDEX `products_name_folded_ft_idx` (`name_folded`);
```

> [!NOTE]
> Add `->searchable()` only to text columns that actually need search (`name`, `sku`, `code`), and combine with indexed `SelectFilter` and `Resource::query($user)` scopes.

:::cards
- tables/search-and-filters | Search and filters | Configure `searchable()` columns, relationship filters, and sorting on PHP tables.
- reference/http-contract | Schema v1 and HTTP contract | Detailed search and `LIKE`-escaping specification.
:::
