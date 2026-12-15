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
// tilde, breve, hook above, horn, dot below (U+0300..U+0323).
var marks = []rune{'̀', '́', '̂', '̃', '̆', '̉', '̛', '̣'}

// postgresTranslateFrom and postgresTranslateTo are built once from fold.Table and marks for
// PostgreSQL translate(lower(cast(col as text)), from, to): every marked letter maps to its plain
// ASCII letter, and the trailing combining marks past len(to) are removed by translate().
var postgresTranslateFrom, postgresTranslateTo = translateTables()

func translateTables() (string, string) {
	var from, to strings.Builder
	for _, letter := range fold.Table {
		for _, marked := range letter.Marked {
			from.WriteRune(marked)
			to.WriteRune(letter.Plain)
		}
	}
	for _, mark := range marks {
		from.WriteRune(mark)
	}
	return from.String(), to.String()
}

// search narrows builder to rows where any of columns (of table) contains text: case-insensitive and
// Vietnamese accent-insensitive "contains", joined by OR (schema/v1/http-contract.md §5). On every
// supported database the text is folded with fold.Fold and escaped with fold.Contains, and each column
// is folded with the same table in SQL: tinoleaf_fold (when sqlitefold is imported) or nested
// replace() on SQLite, translate(lower(cast(... as text)), ...) on PostgreSQL, and nested replace()
// over lower(cast(... as char)) on MySQL / MariaDB. Column and table names come from the typed
// declarations (checked as plain identifiers at boot), never from the request; the text is always
// bound, with %, _ and \ matching only themselves.
func search[M any](ctx context.Context, builder *model.Builder[M], table string, columns []string, text string) (*model.Builder[M], error) {
	text = strings.TrimSpace(text)
	if text == "" || len(columns) == 0 {
		return builder, nil
	}
	dialect := db.From(ctx).Dialect()
	pattern := fold.Contains(fold.Fold(text))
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

// quoteColumn quotes table.column using dialect's identifier delimiters.
func quoteColumn(dialect db.Dialect, table, column string) string {
	switch dialect {
	case db.MySQL, db.MariaDB:
		return "`" + table + "`.`" + column + "`"
	default:
		return `"` + table + `"."` + column + `"`
	}
}

// searchedColumn is the condition "column contains ?" for one bound LIKE pattern escaped with a
// backslash, with Vietnamese accent folding on SQLite, PostgreSQL, and MySQL / MariaDB.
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
		expr := nestedReplace("lower(cast(" + quoteColumn(dialect, table, column) + " as char))")
		return expr + " like ? escape '\\\\'", nil
	default:
		quoted := quoteColumn(dialect, table, column)
		return "translate(lower(cast(" + quoted + " as text)), '" + postgresTranslateFrom + "', '" + postgresTranslateTo + `') like ? escape '\'`, nil
	}
}

// nestedReplace wraps base in replace() calls removing combining marks in marks and mapping every
// marked letter in fold.Table to its plain ASCII letter.
func nestedReplace(sql string) string {
	for _, mark := range marks {
		sql = "replace(" + sql + ", '" + string(mark) + "', '')"
	}
	for _, letter := range fold.Table {
		for _, marked := range letter.Marked {
			sql = "replace(" + sql + ", '" + string(marked) + "', '" + string(letter.Plain) + "')"
		}
	}
	return sql
}

// foldedColumn is "table"."column" folded in SQLite like fold.Fold folds the search text.
func foldedColumn(table, column string) (string, error) {
	if !plainIdentifier(table) || !plainIdentifier(column) {
		return "", fmt.Errorf("tinoleaf search: `%s.%s` is not a plain table and column name", table, column)
	}
	quoted := quoteColumn(db.SQLite, table, column)
	if foldsql.Registered.Load() {
		return foldsql.Function + "(" + quoted + ")", nil
	}
	// SQLite's lower() changes only ASCII letters, which is why upper-case marked letters are in the table.
	return nestedReplace("lower(" + quoted + ")"), nil
}
