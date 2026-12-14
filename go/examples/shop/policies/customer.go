package policies

import (
	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// CustomerViewAny: who may list customers. Administrators.
var CustomerViewAny auth.Ability[models.User] = isAdmin

// CustomerView: who may open one customer.
func CustomerView(*models.Customer) auth.Ability[models.User] { return isAdmin }

// CustomerCreate: who may add customers.
var CustomerCreate auth.Ability[models.User] = isAdmin

// CustomerUpdate: who may change a customer.
func CustomerUpdate(*models.Customer) auth.Ability[models.User] { return isAdmin }

// CustomerDelete: who may delete a customer.
func CustomerDelete(*models.Customer) auth.Ability[models.User] { return isAdmin }
