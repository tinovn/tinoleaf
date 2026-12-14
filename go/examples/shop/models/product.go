package models

import "time"

// Product is a bakery item listed in the shop catalog.
type Product struct {
	ID         int64  `json:"id"`
	CategoryID int64  `json:"category_id"`
	Name       string `json:"name"`
	SKU        string `json:"sku"`
	// Price is stored in whole dong, with no fractional part.
	Price        int64     `json:"price"`
	ComparePrice *int64    `json:"compare_price"`
	Stock        int32     `json:"stock" db:",default"`
	IsVisible    bool      `json:"is_visible"`
	Description  *string   `json:"description"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`

	Category *Category `json:"category,omitzero" model:"belongs_to"`
}
