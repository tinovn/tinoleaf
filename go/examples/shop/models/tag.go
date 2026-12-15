package models

import "time"

// Tag labels products through the product_tag join table.
type Tag struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`

	Products []Product `json:"products,omitzero" model:"belongs_to_many"`
}
