package policies

import (
	"context"

	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// docs:start warehouse-policy

// ViewWarehouse lets kitchen and stock staff, and administrators, into the Bếp & Kho panel.
func ViewWarehouse(_ context.Context, user *models.User) error {
	return auth.Allow(user.IsAdmin || user.IsWarehouse)
}

// docs:end

// nobody refuses everyone: orders are not created or changed in the Bếp & Kho panel, and products are not
// added or deleted there.
func nobody(context.Context, *models.User) error { return auth.Allow(false) }

// PreparingOrderView: who may list and open the orders to prepare.
func PreparingOrderView(*models.Order) auth.Ability[models.User] { return ViewWarehouse }

// PreparingOrderChange: nobody changes or deletes an order from the Bếp & Kho panel.
func PreparingOrderChange(*models.Order) auth.Ability[models.User] { return nobody }

// StockUpdate: who may change a product's stock.
func StockUpdate(*models.Product) auth.Ability[models.User] { return ViewWarehouse }

// StockDelete: nobody deletes a product from the Bếp & Kho panel.
func StockDelete(*models.Product) auth.Ability[models.User] { return nobody }

// WarehouseNone: nobody creates a record in the Bếp & Kho panel.
var WarehouseNone auth.Ability[models.User] = nobody

// WarehouseViewAny: who may list records in the Bếp & Kho panel.
var WarehouseViewAny auth.Ability[models.User] = ViewWarehouse
