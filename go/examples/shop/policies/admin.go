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

// LoginGuard refuses accounts whose email is not verified or that are locked. Tinoleaf asks it at sign-in
// and on every request.
func LoginGuard(user *models.User) bool {
	return user.EmailVerifiedAt != nil && user.LockedAt == nil
}

// docs:end

// isAdmin is every permission of the Shop resources: administrators may do everything.
func isAdmin(_ context.Context, user *models.User) error {
	return auth.Allow(user.IsAdmin)
}

// IsAdmin allows administrators (used for shared table shortcuts and admin-only panel abilities).
var IsAdmin auth.Ability[models.User] = isAdmin

// isOwner: an administrator with the owner role.
func isOwner(user *models.User) bool { return user.IsAdmin && user.Role == "owner" }

// StaffViewAny lets the owner list the staff and open the staff table.
func StaffViewAny(_ context.Context, user *models.User) error { return auth.Allow(isOwner(user)) }

// StaffView: who may see a staff account.
func StaffView(*models.User) auth.Ability[models.User] { return StaffViewAny }

// StaffChange: staff accounts are not edited or deleted from the staff table.
func StaffChange(*models.User) auth.Ability[models.User] { return nobody }

// StaffNone: staff accounts are not created from the staff table (use make:tinoleaf-user).
var StaffNone auth.Ability[models.User] = nobody

// StaffLock lets the owner lock another account that is open; nobody locks their own account.
func StaffLock(staff *models.User) auth.Ability[models.User] {
	return func(_ context.Context, user *models.User) error {
		return auth.Allow(isOwner(user) && staff.ID != user.ID && staff.LockedAt == nil)
	}
}

// StaffUnlock lets the owner unlock a locked account.
func StaffUnlock(staff *models.User) auth.Ability[models.User] {
	return func(_ context.Context, user *models.User) error {
		return auth.Allow(isOwner(user) && staff.LockedAt != nil)
	}
}
