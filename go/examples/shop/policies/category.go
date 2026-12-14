package policies

import (
	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// CategoryViewAny: who may list categorys. Administrators.
var CategoryViewAny auth.Ability[models.User] = isAdmin

// CategoryView: who may open one category.
func CategoryView(*models.Category) auth.Ability[models.User] { return isAdmin }

// CategoryCreate: who may add categorys.
var CategoryCreate auth.Ability[models.User] = isAdmin

// CategoryUpdate: who may change a category.
func CategoryUpdate(*models.Category) auth.Ability[models.User] { return isAdmin }

// CategoryDelete: who may delete a category.
func CategoryDelete(*models.Category) auth.Ability[models.User] { return isAdmin }
