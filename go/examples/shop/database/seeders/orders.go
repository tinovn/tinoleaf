package seeders

import (
	"context"
	"strconv"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/date"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

const (
	orderCount     = 300
	firstOrderCode = 10_183
)

// orders seeds the fixed 300 orders spanning roughly 50 days, ending with code 10482.
func orders(ctx context.Context) error {
	if err := laravel.CallSeeder(ctx, "customers"); err != nil {
		return err
	}

	customers, err := model.Query[models.Customer]().OrderBy("id").Get(ctx)
	if err != nil {
		return err
	}
	now := date.Now(ctx).UTC()
	rows := make([]models.Order, orderCount)

	for i := range orderCount {
		code := strconv.Itoa(firstOrderCode + i)
		offsetMinutes := int64((orderCount-1-i)*4*60 + (i%3)*17)
		placedAt := now.Add(-time.Duration(offsetMinutes) * time.Minute)

		var customerID *int64
		switch {
		case i == 299:
			customerID = new(customers[0].ID)
		case i == 298:
			customerID = new(customers[1].ID)
		case i == 297:
			customerID = new(customers[2].ID)
		case i == 296:
			customerID = new(customers[3].ID)
		case i%25 == 24:
			customerID = nil
		default:
			customerID = new(customers[(i*7)%len(customers)].ID)
		}

		itemsCount := int32(1 + (i*3)%5)
		var total int64
		switch i {
		case 299:
			total = 515_000
		case 298:
			total = 390_000
		case 297:
			total = 268_000
		default:
			total = int64(((i*53)%40+5)*10_000 + 20_000)
		}

		var status models.OrderStatus
		switch {
		case i == 299:
			status = models.OrderStatusNew
		case i == 298:
			status = models.OrderStatusPaid
		case i == 297:
			status = models.OrderStatusShip
		case offsetMinutes < 48*60:
			if i%2 == 0 {
				status = models.OrderStatusNew
			} else {
				status = models.OrderStatusShip
			}
		case i%15 == 0:
			status = models.OrderStatusCancel
		case i%40 == 7:
			status = models.OrderStatusRefund
		default:
			status = models.OrderStatusPaid
		}

		rows[i] = models.Order{
			Code:       code,
			CustomerID: customerID,
			ItemsCount: itemsCount,
			Total:      total,
			Status:     status,
			PlacedAt:   placedAt,
			CreatedAt:  placedAt,
			UpdatedAt:  placedAt,
		}
	}

	return model.InsertMany(ctx, rows)
}
