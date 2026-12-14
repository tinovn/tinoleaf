package factories

import (
	"go.laravel.com/factory"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

var orderBase = factory.New(func(fake *factory.Faker) models.Order {
	return models.Order{
		Code:       fake.Unique().Alphanumeric(8),
		ItemsCount: int32(fake.Number(1, 5)),
		Total:      int64(fake.Number(10, 2_000)) * 1_000,
		Status:     models.OrderStatusNew,
		PlacedAt:   fake.Now(),
	}
})

// Order makes a new order with a customer of its own.
var Order = orderBase.For("customer", Customer)

// GuestOrder makes a new order without a customer and creates no customer row.
var GuestOrder = orderBase

// Paid marks an order as paid.
func Paid(_ *factory.Faker, order *models.Order) {
	order.Status = models.OrderStatusPaid
}
