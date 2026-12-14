// Package sqlitefold makes Tinoleaf's search on SQLite fast: imported for its side effect,
//
//	import _ "github.com/tinovn/tinoleaf/go/sqlitefold"
//
// it registers the SQL function tinoleaf_fold (Vietnamese marks and đ removed, lower case, the same
// folding as the search text) with modernc.org/sqlite, the driver of go.laravel.com/db/sqlite. Without
// it, Tinoleaf folds columns with nested replace() calls, which gives the same results more slowly. The
// core module does not import SQLite: only applications on SQLite import this package.
package sqlitefold

import (
	"database/sql/driver"

	"modernc.org/sqlite"

	"github.com/tinovn/tinoleaf/go/fold"
	"github.com/tinovn/tinoleaf/go/internal/foldsql"
)

func init() {
	err := sqlite.RegisterDeterministicScalarFunction(foldsql.Function, 1, func(_ *sqlite.FunctionContext, args []driver.Value) (driver.Value, error) {
		switch v := args[0].(type) {
		case string:
			return fold.Fold(v), nil
		case []byte:
			return fold.Fold(string(v)), nil
		case nil:
			return nil, nil
		default:
			return v, nil
		}
	})
	if err != nil {
		panic("tinoleaf/sqlitefold: " + err.Error())
	}
	foldsql.Registered.Store(true)
}
