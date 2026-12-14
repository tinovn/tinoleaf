package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createOrdersTable(ctx context.Context) error {
	return schema.Create(ctx, "orders", func(table *schema.Blueprint) {
		table.ID()
		table.String("code").Unique()
		table.ForeignID("customer_id").Nullable().Constrained().NullOnDelete()
		table.Integer("items_count")
		// Whole dong, with no fractional part.
		table.BigInteger("total")
		table.String("status").Default("new")
		table.Timestamp("placed_at")
		table.Timestamps()

		table.Index("status", "placed_at")
		table.Index("customer_id", "placed_at")
	})
}
