package factories

import (
	"go.laravel.com/factory"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// Customer makes a regular-tier customer with a unique email address.
var Customer = factory.New(func(fake *factory.Faker) models.Customer {
	return models.Customer{
		Name:  fake.Name(),
		Email: fake.Unique().Email(),
		Tier:  "regular",
	}
})
