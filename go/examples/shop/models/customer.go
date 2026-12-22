package models

import "time"

// Customer is a shop buyer whose orders may reference this record.
type Customer struct {
	ID      int64   `json:"id"`
	Name    string  `json:"name"`
	Email   string  `json:"email"`
	Phone   *string `json:"phone"`
	TaxCode *string `json:"tax_code"`
	IDCard  *string `json:"id_card"`
	// Tier is one of "regular" (Thường), "vip" (Thân thiết), or "new" (Mới).
	Tier      string    `json:"tier" db:",default"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`

	Orders []Order `json:"orders,omitzero" model:"has_many"`
}
