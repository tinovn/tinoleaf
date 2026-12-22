package migrations

import (
	"context"

	tinoleaf "github.com/tinovn/tinoleaf/go"
)

// createTinoleafSavedViewsTable creates the database table for personal and team-shared table shortcuts.
func createTinoleafSavedViewsTable(ctx context.Context) error {
	return tinoleaf.CreateSavedViewsTable(ctx)
}
