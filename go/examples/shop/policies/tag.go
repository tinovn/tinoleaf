package policies

import (
	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// TagViewAny: who may list tags. Administrators.
var TagViewAny auth.Ability[models.User] = isAdmin

// TagView: who may open one tag.
func TagView(*models.Tag) auth.Ability[models.User] { return isAdmin }

// TagCreate: who may add tags.
var TagCreate auth.Ability[models.User] = isAdmin

// TagUpdate: who may change a tag.
func TagUpdate(*models.Tag) auth.Ability[models.User] { return isAdmin }

// TagDelete: who may delete a tag.
func TagDelete(*models.Tag) auth.Ability[models.User] { return isAdmin }
