// Package policies decides who may use the admin panel and what they may do with each model. Permissions
// live in code, not in environment variables.
package policies

import (
	"context"

	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// docs:start admin-policy

// ViewPanel lets users with IsAdmin into the admin panel.
func ViewPanel(_ context.Context, user *models.User) error {
	return auth.Allow(user.IsAdmin)
}

// LoginGuard refuses accounts whose email is not verified. Tinoleaf asks it at sign-in and on every request.
func LoginGuard(user *models.User) bool {
	return user.EmailVerifiedAt != nil
}

// docs:end

// isAdmin is every permission of the Shop resources: administrators may do everything.
func isAdmin(_ context.Context, user *models.User) error {
	return auth.Allow(user.IsAdmin)
}
