package factories

import (
	"go.laravel.com/factory"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// Category makes a product category with a unique slug.
var Category = factory.New(func(fake *factory.Faker) models.Category {
	return models.Category{
		Name: fake.Words(2),
		Slug: fake.Unique().Slug(),
	}
})
