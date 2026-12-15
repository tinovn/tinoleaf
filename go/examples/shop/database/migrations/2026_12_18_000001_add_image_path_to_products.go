package migrations

import (
	"context"

	"go.laravel.com/schema"
)

// addImagePathToProducts adds the optional private storage key of a product's photo.
func addImagePathToProducts(ctx context.Context) error {
	return schema.Alter(ctx, "products", func(table *schema.Blueprint) {
		table.String("image_path").Nullable()
	})
}
