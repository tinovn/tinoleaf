---
title: SqliteFold and Fold
navTitle: SqliteFold and Fold
groupTitle: Guides
description: Accelerate accent-insensitive Vietnamese search on SQLite using Tinoleaf\Search\SqliteFold, Tinoleaf\Search\Fold, and Tinoleaf\Search\Search in PHP 8.4.
order: 53
---

Tinoleaf PHP places Vietnamese accent folding in the `Tinoleaf\Search` namespace with three focused classes:

- `Tinoleaf\Search\Fold` — pure PHP Vietnamese character normalization and `LIKE` wildcard escaping.
- `Tinoleaf\Search\SqliteFold` — registers the deterministic `tinoleaf_fold` SQLite scalar function on `Pdo\Sqlite` (PHP 8.4) and tracks each PDO handle in a `WeakMap`.
- `Tinoleaf\Search\Search` — applies grouped `where(...)` accent-insensitive search across SQLite, PostgreSQL, and MySQL / MariaDB.

## Registering `SqliteFold` {#registering-sqlitefold}

`TinoleafServiceProvider` calls `SqliteFold::listen($events, $db)` during boot to listen for `ConnectionEstablished` and register `tinoleaf_fold` on every open or reconnected SQLite connection automatically. You can also register it manually on a specific connection (for example, in unit tests using an in-memory SQLite connection):

```php check="SqliteFold,register,isRegistered"
use Illuminate\Support\Facades\DB;
use Tinoleaf\Search\SqliteFold;

$connection = DB::connection('sqlite');
SqliteFold::register($connection);
SqliteFold::isRegistered($connection); // true
```

On PostgreSQL or MySQL, `SqliteFold::register()` is a safe no-op. On SQLite connections where `tinoleaf_fold` is not registered, `Search::apply()` automatically falls back to nested SQL `replace()` calls around `lower()`, producing identical search results at lower speed.

## Using `Fold` and `Search` directly {#using-go-fold}

`Tinoleaf\Search` classes are public so your own application queries or tests can share Tinoleaf's exact normalization rules:

```php check="Fold,Search,fold,contains,apply"
use App\Models\Product;
use Tinoleaf\Search\Fold;
use Tinoleaf\Search\Search;

$plain = Fold::fold('Bánh KEM Đặc'); // 'banh kem dac'
$pattern = Fold::contains($plain);   // '%banh kem dac%' with \, % and _ escaped

$query = Search::apply(Product::query(), 'products', ['name', 'sku'], 'banh mi');
```

| Public API | Description |
| --- | --- |
| `Fold::fold(string $text): string` | Drops combining marks in `U+0300..U+036F` (NFD text), maps all 132 accented Vietnamese vowels plus `đ` and `Đ` to plain ASCII, and lowercases Unicode text |
| `Fold::contains(string $text): string` | Wraps text in `%...%` for `LIKE ? ESCAPE '\'`, escaping `\`, `%`, and `_` with `\` |
| `Fold::TABLE` | Lookup table of the 7 ASCII target letters (`a`, `e`, `i`, `o`, `u`, `y`, `d`) and their 134 Vietnamese marked characters |
| `SqliteFold::register($conn)` / `listen($events, $db)` / `isRegistered($conn)` | Registers and checks the deterministic `tinoleaf_fold` SQLite function via `Pdo\Sqlite::createFunction` |
| `Search::apply($query, $table, $columns, $text)` | Combines searchable columns with `OR` inside a single `where(...)` group for SQLite, PostgreSQL, and MySQL / MariaDB |

:::cards
- tables/search-and-filters | Search and filters | Combine `->searchable()` columns with table filters and sorting.
- getting-started/installation | Installation | Full Laravel 13 setup with Tinoleaf PHP.
:::
