package migrations

import (
	"context"

	tinoleaf "github.com/tinovn/tinoleaf/go"
)

// createTinoleafNotificationsTable creates the database table for Tinoleaf panel notifications.
func createTinoleafNotificationsTable(ctx context.Context) error {
	return tinoleaf.CreateNotificationsTable(ctx)
}
