package models

import "time"

// OrderStatus represents the lifecycle state of an order.
type OrderStatus string

const (
	// OrderStatusNew is a newly placed order awaiting processing.
	OrderStatusNew OrderStatus = "new"
	// OrderStatusShip is an order currently in transit.
	OrderStatusShip OrderStatus = "ship"
	// OrderStatusPaid is a paid order.
	OrderStatusPaid OrderStatus = "paid"
	// OrderStatusCancel is a cancelled order.
	OrderStatusCancel OrderStatus = "cancel"
	// OrderStatusRefund is a refunded order.
	OrderStatusRefund OrderStatus = "refund"
)

// Order records a customer or guest purchase in the shop.
type Order struct {
	ID         int64  `json:"id"`
	Code       string `json:"code"`
	CustomerID *int64 `json:"customer_id"`
	ItemsCount int32  `json:"items_count"`
	// Total is stored in whole dong, with no fractional part.
	Total     int64       `json:"total"`
	Status    OrderStatus `json:"status" db:",default"`
	Note      *string     `json:"note"`
	PlacedAt  time.Time   `json:"placed_at"`
	CreatedAt time.Time   `json:"created_at"`
	UpdatedAt time.Time   `json:"updated_at"`

	Customer *Customer `json:"customer,omitzero" model:"belongs_to"`
}
