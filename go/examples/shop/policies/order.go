package policies

import (
	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// OrderViewAny: who may list orders. Administrators.
var OrderViewAny auth.Ability[models.User] = isAdmin

// OrderView: who may open one order.
func OrderView(*models.Order) auth.Ability[models.User] { return isAdmin }

// OrderCreate: who may add orders.
var OrderCreate auth.Ability[models.User] = isAdmin

// OrderUpdate: who may change a order.
func OrderUpdate(*models.Order) auth.Ability[models.User] { return isAdmin }

// OrderDelete: who may delete a order.
func OrderDelete(*models.Order) auth.Ability[models.User] { return isAdmin }
