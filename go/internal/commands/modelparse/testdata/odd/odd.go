package odd

import (
	"time"

	"go.laravel.com/date"
)

// Priority is a named enum-like type used to test unsupported kinds and non-struct errors.
type Priority string

// NotAStruct is a type alias used to test non-struct errors.
type NotAStruct = int

// Timestamps is embedded into Odd to test anonymous struct fields.
type Timestamps struct {
	CreatedAt time.Time
}

// Odd exercises parsing and mapping edge cases.
type Odd struct {
	ID int64 `json:"id" db:"item_id"`
	Timestamps
	*AuditMeta
	unexported     string
	Ignored        string         `db:"-"`
	Renamed        string         `db:"other_name" json:"renamed"`
	WithDefault    string         `db:",default"`
	RenamedDefault int32          `db:"custom_count,default"`
	Hidden         string         `json:"-"`
	RawBytes       []byte         `json:"raw_bytes"`
	Meta           map[string]any `json:"meta"`
	Level          Priority       `json:"level"`
	DueOn          *date.Date     `json:"due_on"`
	StartsOn       date.Date      `json:"starts_on"`
	PublishedAt    *time.Time     `json:"published_at"`
	Views          uint32         `json:"views"`
	Rate           float64        `json:"rate"`
	FloatPrice     float64        `db:"price"`
	FeeVND         uint64         `json:"fee_vnd"`
	Amount         int64          `json:"amount"`
	ShippingAmount int64          `json:"shipping_amount"`
	GrandTotal     int64          `json:"grand_total"`
	VND            int64          `json:"vnd"`
	Notes          string         `json:"notes"`
	Body           *string        `json:"body"`
	CreatorID      int64          `json:"creator_id"`
	Author         *Author        `json:"author,omitzero" model:"belongs_to,foreign_key=creator_id"`
	ReviewerEmail  string         `json:"reviewer_email"`
	Reviewer       *Author        `json:"reviewer,omitzero" model:"belongs_to,foreign_key=reviewer_email,owner_key=email"`
	Ghost          *Author        `json:"ghost,omitzero" model:"belongs_to"`
	ItemsCount     int            `json:"items_count" model:"count"`
	// Documented carries a trimmed doc comment.
	Documented string
}

func (Odd) Rules() {}
