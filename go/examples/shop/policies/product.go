package policies

import (
	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// docs:start product-policy
// ProductViewAny: who may list products. Administrators.
var ProductViewAny auth.Ability[models.User] = isAdmin

// ProductView: who may open one product.
func ProductView(*models.Product) auth.Ability[models.User] { return isAdmin }

// ProductCreate: who may add products.
var ProductCreate auth.Ability[models.User] = isAdmin

// ProductUpdate: who may change a product.
func ProductUpdate(*models.Product) auth.Ability[models.User] { return isAdmin }

// ProductDelete: who may delete a product.
func ProductDelete(*models.Product) auth.Ability[models.User] { return isAdmin }

// ProductRestore: who may bring a product back from the trash.
func ProductRestore(*models.Product) auth.Ability[models.User] { return isAdmin }

// ProductForceDelete: who may delete a product in the trash for good.
func ProductForceDelete(*models.Product) auth.Ability[models.User] { return isAdmin }

// docs:end
