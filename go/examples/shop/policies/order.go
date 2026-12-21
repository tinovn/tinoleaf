package policies

import (
	"context"

	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// OrderViewAny: who may list orders. Administrators.
var OrderViewAny auth.Ability[models.User] = isAdmin

// OrderView: who may open one order.
func OrderView(*models.Order) auth.Ability[models.User] { return isAdmin }

// OrderCreate: who may add orders.
var OrderCreate auth.Ability[models.User] = isAdmin

// OrderUpdate: who may change an order (cancelled orders are locked).
func OrderUpdate(o *models.Order) auth.Ability[models.User] {
	return func(_ context.Context, u *models.User) error {
		return auth.Allow(u.IsAdmin && (o == nil || o.Status != models.OrderStatusCancel))
	}
}

// OrderDelete: who may delete a order.
func OrderDelete(*models.Order) auth.Ability[models.User] { return isAdmin }
