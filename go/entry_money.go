package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// MoneyEntry displays a read-only integer minor-unit amount of money: NewMoneyEntry(&o.Total), in VND unless
// Currency says otherwise.
type MoneyEntry struct {
	entryBase
	currency string
	decimals *int
	inWords  bool
}

// NewMoneyEntry returns a money entry for an integer model field pointer (VND in dong, other currencies in
// their smallest unit). It defaults to currency "VND" and omits decimals (treated as 0 by the renderer).
// It panics when field is nil.
func NewMoneyEntry[T IntegerValue](field *T) *MoneyEntry {
	e := &MoneyEntry{
		entryBase: newEntryBase(field),
		currency:  "VND",
	}
	e.def.build = func(n nodeName) schema.Entry {
		return schema.MoneyEntry{
			Name:     n.Name,
			Label:    e.resolvedLabel(n.Label),
			Currency: e.currency,
			Decimals: cloneIntPtr(e.decimals),
			Span:     e.span,
			InWords:  e.inWords,
		}
	}
	return e
}

// Label sets the entry label. Default: derived from the column name.
func (e *MoneyEntry) Label(label string) *MoneyEntry {
	e.setLabel(label)
	return e
}

// ColumnSpanFull stretches the entry across the entire row of a multi-column infolist section.
func (e *MoneyEntry) ColumnSpanFull() *MoneyEntry {
	e.setColumnSpanFull()
	return e
}

// Currency sets the ISO 4217 currency code, such as "USD". Default: "VND".
func (e *MoneyEntry) Currency(currency string) *MoneyEntry {
	e.currency = currency
	return e
}

// Decimals sets the minor-unit digits of the currency, such as 2 when values count cents. Default: unset (0,
// as for VND).
func (e *MoneyEntry) Decimals(decimals uint8) *MoneyEntry {
	d := int(decimals)
	e.decimals = &d
	return e
}

// InWords displays the amount written out in words beneath the formatted number.
func (e *MoneyEntry) InWords() *MoneyEntry {
	e.inWords = true
	return e
}
