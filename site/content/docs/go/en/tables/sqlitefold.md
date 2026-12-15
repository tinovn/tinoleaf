---
title: SQLite accent folding
navTitle: SQLite accent folding
groupTitle: Guides
description: Accelerate accent-insensitive Vietnamese search on SQLite using github.com/tinovn/tinoleaf/go/sqlitefold and github.com/tinovn/tinoleaf/go/fold.
order: 53
---

The Go module splits Vietnamese text folding into two subpackages so the core `tinoleaf` package stays free of any C or pure-Go SQLite driver dependency:

- `github.com/tinovn/tinoleaf/go/fold` — pure Go Vietnamese rune normalization and `LIKE` pattern escaping.
- `github.com/tinovn/tinoleaf/go/sqlitefold` — side-effect registration of the deterministic `tinoleaf_fold` SQLite function on `modernc.org/sqlite`.

## Registering `go/sqlitefold` {#registering-sqlitefold}

Add a blank import in `bootstrap/app.go` alongside `go.laravel.com/db/sqlite`:

```go file="bootstrap/app.go" check="New"
import (
	tinoleaf "github.com/tinovn/tinoleaf/go"
	_ "github.com/tinovn/tinoleaf/go/sqlitefold"
)
```

During `init()`, `sqlitefold` calls `sqlite.RegisterDeterministicScalarFunction("tinoleaf_fold", 1, ...)` on `modernc.org/sqlite` and sets an atomic flag telling `tinoleaf`'s query builder that `tinoleaf_fold(column)` is available.

If your application uses PostgreSQL or MySQL—or omits the blank import—the core package never pulls `modernc.org/sqlite` into your binary. On SQLite without `sqlitefold`, Tinoleaf automatically falls back to nested SQL `replace()` calls around `lower()`, producing identical search results at lower speed.

## Using `go/fold` directly {#using-go-fold}

`github.com/tinovn/tinoleaf/go/fold` exports its folding helpers so your own application queries or tests can match Tinoleaf's exact normalization rules:

```go check="Fold,Contains,Table,Letter"
import "github.com/tinovn/tinoleaf/go/fold"

plain := fold.Fold("Bánh KEM Đặc") // "banh kem dac"
pattern := fold.Contains(plain)    // "%banh kem dac%" with \, % and _ escaped
```

| Export | Description |
| --- | --- |
| `fold.Fold(s string) string` | Drops combining marks in `U+0300..U+036F` (NFD text), maps all 132 accented Vietnamese vowels plus `đ` and `Đ` to plain ASCII, and lowercases every rune |
| `fold.Contains(s string) string` | Wraps `s` in `%...%` for `LIKE ? ESCAPE '\'`, escaping `\`, `%`, and `_` with `\` |
| `fold.Table` (`[]fold.Letter`) | Lookup table of the 7 ASCII target letters (`a`, `e`, `i`, `o`, `u`, `y`, `d`) and their 134 Vietnamese marked runes |

:::cards
- tables/search-and-filters | Search and filters | Combine `.Searchable()` columns with table filters and sorting.
- getting-started/installation | Installation | See full `bootstrap/app.go` setup with `sqlitefold`.
:::
