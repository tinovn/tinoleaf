package tinoleaf

import (
	"context"
	"fmt"
	"strings"

	"go.laravel.com/db"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/fold"
	"github.com/tinovn/tinoleaf/go/internal/foldsql"
)

// marks are the combining marks of Vietnamese, for text stored decomposed: grave, acute, circumflex,
// tilde, breve, hook above, horn, dot below.
var marks = []rune{'̀', '́', '̂', '̃', '̆', '̉', '̛', '̣'}

// search narrows builder to rows where any of columns (of table) contains text: case-insensitive "contains",
// joined by OR (schema/v1/http-contract.md §5). On SQLite it also ignores Vietnamese marks: the text is
// folded in Go and each column in SQL, by tinoleaf_fold when package sqlitefold is imported, else by
// nested replace(). Other databases compare case-insensitively (marks still count in 0.1.0). Column and table
// names come from the typed declarations (checked as plain identifiers at boot), never from the request;
// the text is always bound, with %, _ and \ matching only themselves.
func search[M any](ctx context.Context, builder *model.Builder[M], table string, columns []string, text string) (*model.Builder[M], error) {
	text = strings.TrimSpace(text)
	if text == "" || len(columns) == 0 {
		return builder, nil
	}
	dialect := db.From(ctx).Dialect()
	pattern := fold.Contains(strings.ToLower(text))
	if dialect == db.SQLite {
		pattern = fold.Contains(fold.Fold(text))
	}
	var exprs []string
	for _, col := range columns {
		expr, err := searchedColumn(dialect, table, col)
		if err != nil {
			return nil, err
		}
		exprs = append(exprs, expr)
	}
	return builder.WhereGroup(func(q *model.Builder[M]) *model.Builder[M] {
		for i, expr := range exprs {
			if i == 0 {
				q = q.WhereRaw(expr, pattern)
			} else {
				q = q.OrWhereRaw(expr, pattern)
			}
		}
		return q
	}), nil
}

// searchedColumn is the condition "column contains ?" for one bound LIKE pattern escaped with a backslash:
// folded on SQLite, case-insensitive elsewhere (PostgreSQL ilike, MySQL lower(); Vietnamese marks still count
// there in 0.1.0).
func searchedColumn(dialect db.Dialect, table, column string) (string, error) {
	if !plainIdentifier(table) || !plainIdentifier(column) {
		return "", fmt.Errorf("tinoleaf search: `%s.%s` is not a plain table and column name", table, column)
	}
	switch dialect {
	case db.SQLite:
		expr, err := foldedColumn(table, column)
		return expr + ` like ? escape '\'`, err
	case db.MySQL, db.MariaDB:
		// In a MySQL string literal a backslash escapes: '\\' is one backslash.
		return "lower(`" + table + "`.`" + column + "`) like ? escape '\\\\'", nil
	default:
		return `cast("` + table + `"."` + column + `" as text) ilike ? escape '\'`, nil
	}
}

// foldedColumn is "table"."column" folded in SQLite like fold.Fold folds the search text.
func foldedColumn(table, column string) (string, error) {
	if !plainIdentifier(table) || !plainIdentifier(column) {
		return "", fmt.Errorf("tinoleaf search: `%s.%s` is not a plain table and column name", table, column)
	}
	quoted := `"` + table + `"."` + column + `"`
	if foldsql.Registered.Load() {
		return foldsql.Function + "(" + quoted + ")", nil
	}
	// SQLite's lower() changes only ASCII letters, which is why upper-case marked letters are in the table.
	sql := "lower(" + quoted + ")"
	for _, mark := range marks {
		sql = "replace(" + sql + ", '" + string(mark) + "', '')"
	}
	for _, letter := range fold.Table {
		for _, marked := range letter.Marked {
			sql = "replace(" + sql + ", '" + string(marked) + "', '" + string(letter.Plain) + "')"
		}
	}
	return sql, nil
}
