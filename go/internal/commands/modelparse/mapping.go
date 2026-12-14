package modelparse

import (
	"fmt"
	"slices"
	"strings"
)

// Input identifies which Tinoleaf form field a model column maps to.
type Input int

const (
	InputNone Input = iota
	InputText
	InputTextarea
	InputToggle
	InputMoney
	InputNumber
	InputDateTime
	InputDate
	InputSelectRelation
)

// Column identifies which Tinoleaf table column a model column maps to.
type Column int

const (
	ColumnNone Column = iota
	ColumnText
	ColumnToggle
	ColumnMoney
	ColumnNumber
	ColumnDate
	ColumnTextRelation
)

// Mapping holds the form field, table column, and column options derived for one model field.
type Mapping struct {
	Input      Input
	Column     Column
	Searchable bool   // and sortable: string columns named name, title, label, code, sku, email, slug
	MaxLength  int    // 10000 for textarea names, else 0
	Unique     bool   // sku, email, code, slug ("kiểm lại" in the output)
	Skip       string // non-empty: not mapped, with the reason in Vietnamese (e.g. "kiểu OrderStatus chưa hỗ trợ")
}

// titleColumns lists string column names that become searchable/sortable and serve as relationship titles.
var titleColumns = []string{"name", "title", "label", "code", "sku", "email", "slug"}

// uniqueColumns lists string column names that usually carry a unique constraint.
var uniqueColumns = []string{"sku", "email", "code", "slug"}

// longTextColumns lists string column names mapped to a textarea with no table column.
var longTextColumns = []string{
	"description",
	"content",
	"body",
	"note",
	"notes",
	"summary",
	"bio",
	"address",
	"details",
}

// moneyColumns lists exact integer column names holding monetary amounts.
var moneyColumns = []string{"price", "amount", "total"}

// moneySuffixes lists suffixes of integer column names holding monetary amounts.
var moneySuffixes = []string{"_price", "_amount", "_total", "_vnd"}

// Map maps one field of m by the §11 table: string → text (textarea for description, content, body, note, notes,
// summary, bio, address, details: no table column); bool → toggle; integer named price, amount, total or ending in
// _price, _amount, _total, _vnd → money (by Column name); other numbers → number; time.Time → date-time picker + date
// column; date.Date → date picker + date column; a belongs_to foreign key (the field ForeignKey returns) → select +
// text column through the relationship; anything else (named types such as enums, []byte, maps, slices, structs)
// → Skip with a reason. Relationship fields themselves and non-columns → Skip "không phải cột".
func Map(m *Model, f Field) Mapping {
	if f.Column == "" || f.Relation != "" {
		return Mapping{Skip: "không phải cột"}
	}
	if f.Kind == KindOther {
		return skipUnsupported(f.Type)
	}
	if isRelationForeignKey(m, f) {
		return Mapping{
			Input:  InputSelectRelation,
			Column: ColumnTextRelation,
		}
	}

	switch f.Kind {
	case KindString:
		if slices.Contains(longTextColumns, f.Column) {
			return Mapping{
				Input:     InputTextarea,
				Column:    ColumnNone,
				MaxLength: 10000,
			}
		}
		return Mapping{
			Input:      InputText,
			Column:     ColumnText,
			Searchable: slices.Contains(titleColumns, f.Column),
			Unique:     slices.Contains(uniqueColumns, f.Column),
		}
	case KindBool:
		return Mapping{
			Input:  InputToggle,
			Column: ColumnToggle,
		}
	case KindInt, KindUint:
		if isMoneyColumn(f.Column) {
			return Mapping{
				Input:  InputMoney,
				Column: ColumnMoney,
			}
		}
		return Mapping{
			Input:  InputNumber,
			Column: ColumnNumber,
		}
	case KindFloat:
		return Mapping{
			Input:  InputNumber,
			Column: ColumnNumber,
		}
	case KindTime:
		return Mapping{
			Input:  InputDateTime,
			Column: ColumnDate,
		}
	case KindDate:
		return Mapping{
			Input:  InputDate,
			Column: ColumnDate,
		}
	default:
		return skipUnsupported(f.Type)
	}
}

// TitleColumn is the first field of target, in the order name, title, label, code, sku, email, slug, that is a
// string column: the title of a relationship. ok is false when none.
func TitleColumn(target *Model) (Field, bool) {
	if target == nil {
		return Field{}, false
	}
	for _, want := range titleColumns {
		for _, f := range target.Fields {
			if f.Column == want && f.Relation == "" && f.Kind == KindString {
				return f, true
			}
		}
	}
	return Field{}, false
}

func skipUnsupported(typeName string) Mapping {
	if typeName == "" {
		return Mapping{Skip: "kiểu chưa hỗ trợ"}
	}
	return Mapping{Skip: fmt.Sprintf("kiểu %s chưa hỗ trợ", typeName)}
}

func isMoneyColumn(col string) bool {
	if slices.Contains(moneyColumns, col) {
		return true
	}
	for _, suffix := range moneySuffixes {
		if strings.HasSuffix(col, suffix) {
			return true
		}
	}
	return false
}

func isRelationForeignKey(m *Model, f Field) bool {
	if m == nil {
		return false
	}
	switch f.Kind {
	case KindInt, KindUint, KindString:
	default:
		return false
	}
	for _, rel := range m.Fields {
		if rel.Relation != "belongs_to" {
			continue
		}
		if m.hasOwnerKey(rel.Name) {
			continue
		}
		fk, ok := m.ForeignKey(rel)
		if ok && fk.Name == f.Name && fk.Column == f.Column {
			return true
		}
	}
	return false
}
