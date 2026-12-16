package migrations

import (
	"context"

	"go.laravel.com/schema"
)

// addNoteToOrders adds an optional delivery/baking note column on orders.
func addNoteToOrders(ctx context.Context) error {
	return schema.Alter(ctx, "orders", func(table *schema.Blueprint) {
		table.Text("note").Nullable()
	})
}
