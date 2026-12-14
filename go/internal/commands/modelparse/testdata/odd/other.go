package odd

import (
	fake "example.com/fake/date"
	mydate "go.laravel.com/date"
	mytime "time"
)

var tablePrefix = "dyn_"

// AuditMeta is an embedded pointer target declared in another file.
type AuditMeta struct {
	UpdatedBy string
}

// Author is a model declared in a second file of the same package directory.
type Author struct {
	ID    int64
	Label string
}

// CustomTable overrides its table name with a value-receiver string literal and has no title column.
type CustomTable struct {
	ID          int64
	Phone       string
	Description string
}

func (CustomTable) TableName() string {
	return "custom_items"
}

// PtrTable overrides its table name with a pointer-receiver string literal.
// Title appears after Email to verify TitleColumn priority order.
type PtrTable struct {
	ID    int64
	Email string
	Title string
}

func (*PtrTable) TableName() string {
	return `ptr_items`
}

// DynamicTable returns a non-literal expression from TableName, so Parse falls back to the convention.
type DynamicTable struct {
	ID int64
}

func (DynamicTable) TableName() string {
	return tablePrefix + "items"
}

// AliasedTime tests import aliases, shadowed Date types, and package-qualified relationship targets.
type AliasedTime struct {
	ID         int64
	At         mytime.Time
	On         mydate.Date
	Fake       fake.Date
	Foreign    *otherpkg.Remote `model:"belongs_to"`
	RemoteList []*otherpkg.Item `model:"has_many"`
}

func (*Odd) ExtraMethod() {}
