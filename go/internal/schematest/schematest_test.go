package schematest_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/tinovn/tinoleaf/go/internal/schematest"
)

// defOf maps a fixture name to its $defs name: page.shop-products-list.json → Page,
// validation-error.login.json → ValidationError.
func defOf(file string) string {
	if strings.HasPrefix(file, "widget-data.chart-") {
		return "ChartWidgetData"
	}
	if strings.HasPrefix(file, "global-search.") {
		return "GlobalSearchResponse"
	}
	if strings.HasPrefix(file, "notifications-list.") {
		return "NotificationsListResponse"
	}
	if strings.HasPrefix(file, "table-preference.") {
		return "TablePreferencePayload"
	}
	if strings.HasPrefix(file, "saved-views-list.") {
		return "SavedViewsListResponse"
	}
	if strings.HasPrefix(file, "tab-counts.") {
		return "TabCountsResponse"
	}
	if file == "error.record-conflict.json" {
		return "RecordConflictError"
	}
	kebab, _, _ := strings.Cut(strings.TrimSuffix(file, ".json"), ".")
	var b strings.Builder
	for _, part := range strings.Split(kebab, "-") {
		b.WriteString(strings.ToUpper(part[:1]) + part[1:])
	}
	return b.String()
}

func TestEveryFixturePassesTheJSONSchema(t *testing.T) {
	dir := filepath.Join(schematest.SchemaDir(), "fixtures")
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) == 0 {
		t.Fatal("no fixtures")
	}
	for _, e := range entries {
		if e.Name() == "vn-validation-vectors.json" {
			continue
		}
		t.Run(e.Name(), func(t *testing.T) {
			body, err := os.ReadFile(filepath.Join(dir, e.Name()))
			if err != nil {
				t.Fatal(err)
			}
			schematest.Assert(t, defOf(e.Name()), body)
		})
	}
}

func TestTheSchemaRejectsANumericRecordKey(t *testing.T) {
	if err := schematest.Check("Me", []byte(`{"id": 1, "name": "A", "email": "a@example.vn"}`)); err == nil {
		t.Fatal("Me with a numeric id passed; record keys are strings in schema v1")
	}
}
