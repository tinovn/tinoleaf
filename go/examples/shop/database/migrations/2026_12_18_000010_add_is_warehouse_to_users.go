package migrations

import (
	"context"

	"go.laravel.com/schema"
)

// addIsWarehouseToUsers marks kitchen and stock staff: they use /warehouse, not /admin.
func addIsWarehouseToUsers(ctx context.Context) error {
	return schema.Alter(ctx, "users", func(table *schema.Blueprint) {
		table.Boolean("is_warehouse").Default(false)
	})
}
