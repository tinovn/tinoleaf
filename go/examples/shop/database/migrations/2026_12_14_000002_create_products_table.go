package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createProductsTable(ctx context.Context) error {
	return schema.Create(ctx, "products", func(table *schema.Blueprint) {
		table.ID()
		table.ForeignID("category_id").Constrained().RestrictOnDelete()
		table.String("name")
		table.String("sku").Unique()
		// Whole dong, with no fractional part.
		table.BigInteger("price")
		table.BigInteger("compare_price").Nullable()
		table.Integer("stock").Default(0)
		table.Boolean("is_visible").Default(true)
		table.Text("description").Nullable()
		table.Timestamps()

		table.Index("category_id", "name")
	})
}
