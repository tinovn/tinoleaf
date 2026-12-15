package migrations

import (
	"context"

	"go.laravel.com/schema"
)

// addDeletedAtToProducts lets products go to the trash (deleted_at) and come back.
func addDeletedAtToProducts(ctx context.Context) error {
	return schema.Alter(ctx, "products", func(table *schema.Blueprint) {
		table.SoftDeletes()
	})
}
