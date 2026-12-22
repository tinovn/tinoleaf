package migrations

import (
	"context"

	"go.laravel.com/schema"
)

// addVnFieldsToCustomers adds optional tax_code and id_card columns on customers.
func addVnFieldsToCustomers(ctx context.Context) error {
	return schema.Alter(ctx, "customers", func(table *schema.Blueprint) {
		table.String("tax_code").Nullable()
		table.String("id_card").Nullable()
	})
}
