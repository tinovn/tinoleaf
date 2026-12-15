package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func addProductMultiFields(ctx context.Context) error {
	return schema.Alter(ctx, "products", func(table *schema.Blueprint) {
		table.JSON("options").Default("[]")
		table.JSON("allergens").Default("[]")
		table.JSON("channels").Default("[]")
	})
}
