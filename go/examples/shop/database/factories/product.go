package factories

import (
	"go.laravel.com/factory"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// Product makes a visible product with zero stock and a category of its own.
var Product = factory.New(func(fake *factory.Faker) models.Product {
	return models.Product{
		Name:      fake.Words(3),
		SKU:       fake.Unique().Alphanumeric(8),
		Price:     int64(fake.Number(10, 2_000)) * 1_000,
		IsVisible: true,
	}
}).For("category", Category)

// OutOfStock sets a product's stock to zero.
func OutOfStock(_ *factory.Faker, product *models.Product) {
	product.Stock = 0
}
