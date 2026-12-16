package models

import (
	stdjson "encoding/json"
	"time"

	"go.laravel.com/db"
)

// Product is a bakery item listed in the shop catalog.
type Product struct {
	ID         int64  `json:"id"`
	CategoryID int64  `json:"category_id"`
	Name       string `json:"name"`
	SKU        string `json:"sku"`
	// Price is stored in whole dong, with no fractional part.
	Price        int64                        `json:"price"`
	ComparePrice *int64                       `json:"compare_price"`
	OnSale       bool                         `json:"on_sale"`
	SalePrice    *int64                       `json:"sale_price"`
	Stock        int32                        `json:"stock" db:",default"`
	Position     int32                        `json:"position" db:",default"`
	IsVisible    bool                         `json:"is_visible"`
	HiddenReason *string                      `json:"hidden_reason"`
	ImagePath    *string                      `json:"image_path"`
	Description  *string                      `json:"description"`
	Specs        *db.JSON[stdjson.RawMessage] `json:"specs"`
	OptionGroups *db.JSON[stdjson.RawMessage] `json:"option_groups"`
	Options      db.JSON[[]string]            `json:"options" db:",default"`
	Allergens    db.JSON[[]string]            `json:"allergens" db:",default"`
	Channels     db.JSON[[]string]            `json:"channels" db:",default"`
	// DeletedAt is when the product went to the trash; nil while it is on sale.
	DeletedAt *time.Time `json:"deleted_at"`
	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`

	Category *Category `json:"category,omitzero" model:"belongs_to"`
	Tags     []Tag     `json:"tags,omitzero" model:"belongs_to_many"`
}
