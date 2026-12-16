package migrations

import (
	"context"

	"go.laravel.com/schema"
)

// addV18FieldsToCatalog adds option_groups, hidden_reason, and position columns for Tinoleaf 0.2.2.
func addV18FieldsToCatalog(ctx context.Context) error {
	if err := schema.Alter(ctx, "categories", func(table *schema.Blueprint) {
		table.Integer("position").Default(0)
	}); err != nil {
		return err
	}
	return schema.Alter(ctx, "products", func(table *schema.Blueprint) {
		table.JSON("option_groups").Nullable()
		table.Text("hidden_reason").Nullable()
		table.Integer("position").Default(0)
	})
}
