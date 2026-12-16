package migrations

import (
	"context"

	"go.laravel.com/schema"
)

// addStaffFieldsToUsers adds the staff role (owner, manager, kitchen) and the account lock.
func addStaffFieldsToUsers(ctx context.Context) error {
	return schema.Alter(ctx, "users", func(table *schema.Blueprint) {
		table.String("role").Default("manager")
		table.Timestamp("locked_at").Nullable()
		table.Text("lock_reason").Nullable()
	})
}
