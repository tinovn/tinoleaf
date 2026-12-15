package migrations

import (
	"context"

	"go.laravel.com/schema"
)

func createTagsTable(ctx context.Context) error {
	if err := schema.Create(ctx, "tags", func(table *schema.Blueprint) {
		table.ID()
		table.String("name").Unique()
		table.Timestamps()
	}); err != nil {
		return err
	}
	// The product ↔ tag join table: deleting either side for good drops its rows.
	return schema.Create(ctx, "product_tag", func(table *schema.Blueprint) {
		table.ForeignID("product_id").Constrained().CascadeOnDelete()
		table.ForeignID("tag_id").Constrained().CascadeOnDelete()
		table.Unique("product_id", "tag_id")
	})
}
