package tinoleaf

import (
	"strings"
	"testing"

	"go.laravel.com/db"

	"github.com/tinovn/tinoleaf/go/fold"
)

// The search condition per database: always one bound pattern with a declared escape character, so
// %, _ and \ typed by the user match only themselves (schema/v1/http-contract.md §5).
func TestSearchedColumnPerDatabase(t *testing.T) {
	pg, err := searchedColumn(db.Postgres, "products", "name")
	wantPG := `translate(lower(cast("products"."name" as text)), '` + postgresTranslateFrom + `', '` + postgresTranslateTo + `') like ? escape '\'`
	if err != nil || pg != wantPG {
		t.Errorf("postgres: %q %v, want %q", pg, err, wantPG)
	}
	if strings.Contains(pg, "replace(") {
		t.Errorf("postgres should use a single translate(), got %q", pg)
	}

	for _, dialect := range []db.Dialect{db.MySQL, db.MariaDB} {
		got, err := searchedColumn(dialect, "products", "name")
		if err != nil {
			t.Errorf("%v: unexpected err %v", dialect, err)
			continue
		}
		if !strings.Contains(got, "lower(cast(`products`.`name` as char))") {
			t.Errorf("%v: missing backtick-quoted cast as char: %q", dialect, got)
		}
		if strings.Contains(got, `"products"`) {
			t.Errorf("%v: must not double-quote identifiers: %q", dialect, got)
		}
		if !strings.HasSuffix(got, " like ? escape '\\\\'") {
			t.Errorf("%v: missing escaped LIKE suffix: %q", dialect, got)
		}
	}

	sqlite, err := searchedColumn(db.SQLite, "products", "name")
	if err != nil || !strings.HasSuffix(sqlite, ` like ? escape '\'`) {
		t.Errorf("sqlite: %q %v", sqlite, err)
	}
	for _, d := range []db.Dialect{db.SQLite, db.Postgres, db.MySQL, db.MariaDB} {
		if _, err := searchedColumn(d, "products", `name" or 1=1 --`); err == nil {
			t.Errorf("%v accepts a column that is not a plain identifier", d)
		}
		if _, err := searchedColumn(d, "products` or 1=1 --", "name"); err == nil {
			t.Errorf("%v accepts a table that is not a plain identifier", d)
		}
	}
}

func TestTranslateTablesMatchFold(t *testing.T) {
	fromRunes := []rune(postgresTranslateFrom)
	toRunes := []rune(postgresTranslateTo)
	if len(toRunes) != 134 {
		t.Fatalf("len(to) = %d, want 134", len(toRunes))
	}
	if len(fromRunes) != 134+len(marks) {
		t.Fatalf("len(from) = %d, want %d", len(fromRunes), 134+len(marks))
	}
	if strings.ContainsAny(postgresTranslateFrom+postgresTranslateTo, `'\`) {
		t.Fatalf("translate tables must not contain SQL quotes or backslashes")
	}

	index := make(map[rune]int, len(fromRunes))
	for i, r := range fromRunes {
		if _, dup := index[r]; dup {
			t.Fatalf("duplicate rune %U in postgresTranslateFrom", r)
		}
		index[r] = i
	}
	simulatePG := func(s string) string {
		var b strings.Builder
		for _, r := range strings.ToLower(s) {
			if i, ok := index[r]; ok {
				if i < len(toRunes) {
					b.WriteRune(toRunes[i])
				}
				continue
			}
			b.WriteRune(r)
		}
		return b.String()
	}

	for _, letter := range fold.Table {
		for _, marked := range letter.Marked {
			s := string(marked)
			if got, want := simulatePG(s), fold.Fold(s); got != want {
				t.Errorf("letter %q: translate=%q, fold=%q", s, got, want)
			}
		}
	}
	for _, mark := range marks {
		s := "a" + string(mark) + "b"
		if got, want := simulatePG(s), fold.Fold(s); got != want {
			t.Errorf("mark U+%04X: translate=%q, fold=%q", mark, got, want)
		}
	}
	for _, sample := range []string{
		"Bánh mì Đắk Lắk",
		"Sữa đặc Ông Thọ",
		"Ba\u0301nh mi\u0300",
		"Đo\u0302\u0300",
		"Tie\u0302\u0301ng Vie\u0323\u0302t",
		"100%",
		"SKU_01",
		`a\b`,
	} {
		if got, want := simulatePG(sample), fold.Fold(sample); got != want {
			t.Errorf("sample %q: translate=%q, fold=%q", sample, got, want)
		}
	}
}
