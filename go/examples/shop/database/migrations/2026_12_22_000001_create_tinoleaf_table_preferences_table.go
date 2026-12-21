package migrations

import (
	"context"

	tinoleaf "github.com/tinovn/tinoleaf/go"
)

// createTinoleafTablePreferencesTable creates the database table for per-user table customization preferences.
func createTinoleafTablePreferencesTable(ctx context.Context) error {
	return tinoleaf.CreateTablePreferencesTable(ctx)
}
