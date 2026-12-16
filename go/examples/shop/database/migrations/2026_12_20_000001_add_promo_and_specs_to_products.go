package migrations

import (
	"context"

	"go.laravel.com/schema"
)

// addPromoAndSpecsToProducts adds promotion locking fields (on_sale, sale_price) and JSON specs.
func addPromoAndSpecsToProducts(ctx context.Context) error {
	return schema.Alter(ctx, "products", func(table *schema.Blueprint) {
		table.Boolean("on_sale").Default(false)
		table.BigInteger("sale_price").Nullable()
		table.JSON("specs").Nullable()
	})
}
