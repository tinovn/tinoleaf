package tinoleaf

import (
	"strings"
	"testing"

	"go.laravel.com/db"
)

// The search condition per database: always one bound pattern with a declared escape character, so
// %, _ and \ typed by the user match only themselves (schema/v1/http-contract.md §5).
func TestSearchedColumnPerDatabase(t *testing.T) {
	for dialect, want := range map[db.Dialect]string{
		db.Postgres: `cast("products"."name" as text) ilike ? escape '\'`,
		db.MySQL:    "lower(`products`.`name`) like ? escape '\\\\'",
		db.MariaDB:  "lower(`products`.`name`) like ? escape '\\\\'",
	} {
		got, err := searchedColumn(dialect, "products", "name")
		if err != nil || got != want {
			t.Errorf("%v: %q %v, want %q", dialect, got, err, want)
		}
	}
	sqlite, err := searchedColumn(db.SQLite, "products", "name")
	if err != nil || !strings.HasSuffix(sqlite, ` like ? escape '\'`) {
		t.Errorf("sqlite: %q %v", sqlite, err)
	}
	for _, d := range []db.Dialect{db.SQLite, db.Postgres, db.MySQL} {
		if _, err := searchedColumn(d, "products", `name" or 1=1 --`); err == nil {
			t.Errorf("%v accepts a column that is not a plain identifier", d)
		}
	}
}
