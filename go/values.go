package tinoleaf

import (
	"reflect"
	"time"

	"go.laravel.com/date"
	"go.laravel.com/db"
)

// Type sets of the model fields each column and field accepts. A pointer type is a nullable column.

// TextValue is a field a text input edits.
type TextValue interface{ ~string | *string }

// BoolValue is a field a toggle shows or edits.
type BoolValue interface{ ~bool | *bool }

// StringListValue is a field storing a JSON list of strings, edited by MultiSelect, CheckboxList, or TagsInput.
type StringListValue interface {
	~[]string | *[]string | db.JSON[[]string] | *db.JSON[[]string]
}

// FileValue is a field a file upload stores its paths in: one path, or a list of paths.
type FileValue interface{ TextValue | StringListValue }

// IntegerValue is a field of whole numbers; money is always one, in the currency's smallest unit (đồng).
type IntegerValue interface {
	~int | ~int8 | ~int16 | ~int32 | ~int64 | ~uint | ~uint8 | ~uint16 | ~uint32 | ~uint64 |
		*int | *int8 | *int16 | *int32 | *int64 | *uint | *uint8 | *uint16 | *uint32 | *uint64
}

// NumberValue is a field of numbers, whole or not.
type NumberValue interface {
	IntegerValue | ~float32 | ~float64 | *float32 | *float64
}

// DateValue is a calendar date without a time of day.
type DateValue interface{ date.Date | *date.Date }

// DateTimeValue is an instant, shown in the panel's time zone.
type DateTimeValue interface{ time.Time | *time.Time }

// TemporalValue is a date or an instant.
type TemporalValue interface{ DateValue | DateTimeValue }

var dateType = reflect.TypeFor[date.Date]()
