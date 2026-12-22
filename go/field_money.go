package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// MoneyInput is an integer minor-unit currency form field: NewMoneyInput(&p.Price), in VND unless Currency
// says otherwise, and at least 0 unless Min says otherwise.
type MoneyInput struct {
	fieldBase
	currency string
	decimals *int
	min      *int64
	max      *int64
	inWords  bool
}

// NewMoneyInput returns a money field for an integer model field pointer (VND in dong, other currencies in
// their smallest unit). It defaults to currency "VND", omits decimals (0 for VND), and sets min to 0.
// It panics when field is nil.
func NewMoneyInput[T IntegerValue](field *T) *MoneyInput {
	return buildMoneyInput(newFieldBase(field))
}

// NewInputMoney returns an untyped money field for a custom action dialog.
func NewInputMoney(name, label string) *MoneyInput {
	return buildMoneyInput(newInputFieldBase(name, label))
}

func buildMoneyInput(base fieldBase) *MoneyInput {
	zero := int64(0)
	f := &MoneyInput{
		fieldBase: base,
		currency:  "VND",
		min:       &zero,
	}
	f.def.build = func(n nodeName) schema.Field {
		return schema.MoneyField{
			Name:                n.Name,
			Label:               f.resolvedLabel(n.Label),
			Required:            f.def.required,
			Disabled:            f.disabled,
			DisabledWhen:        n.DisabledWhen,
			VisibleWhen:         n.VisibleWhen,
			Hint:                f.hint,
			Placeholder:         f.placeholder,
			Span:                f.span,
			Default:             f.defaultVal,
			Currency:            f.currency,
			Decimals:            cloneIntPtr(f.decimals),
			Min:                 cloneInt64Ptr(f.min),
			Max:                 cloneInt64Ptr(f.max),
			InWords:             f.inWords,
			KeepOnCreateAnother: f.def.keepOnCreateAnother,
		}
	}
	return f
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *MoneyInput) Label(label string) *MoneyInput {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *MoneyInput) Required() *MoneyInput {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *MoneyInput) Disabled() *MoneyInput {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// On save, values submitted for a locked field are ignored by the server.
func (f *MoneyInput) DisabledWhen(cond Condition) *MoneyInput {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *MoneyInput) VisibleWhen(cond Condition) *MoneyInput {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *MoneyInput) Hint(hint string) *MoneyInput {
	f.setHint(hint)
	return f
}

// Placeholder sets the placeholder text inside the input.
func (f *MoneyInput) Placeholder(placeholder string) *MoneyInput {
	f.setPlaceholder(placeholder)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *MoneyInput) ColumnSpanFull() *MoneyInput {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *MoneyInput) ColumnSpan(n int) *MoneyInput {
	f.setColumnSpan(n)
	return f
}

// Currency sets the ISO 4217 currency code, such as "USD". Default: "VND".
func (f *MoneyInput) Currency(currency string) *MoneyInput {
	f.currency = currency
	return f
}

// Decimals sets the minor-unit digits of the currency, such as 2 when values count cents. Default: unset (0,
// as for VND).
func (f *MoneyInput) Decimals(decimals uint8) *MoneyInput {
	d := int(decimals)
	f.decimals = &d
	return f
}

// Min sets the smallest value the field accepts, in the stored minor unit (default 0); keep it aligned with
// server rules.
func (f *MoneyInput) Min(min int64) *MoneyInput {
	v := min
	f.min = &v
	return f
}

// Max sets the largest value the field accepts, in the stored minor unit; keep it aligned with server rules.
func (f *MoneyInput) Max(max int64) *MoneyInput {
	v := max
	f.max = &v
	return f
}

// Default sets the initial value on the create form, in the stored minor unit.
func (f *MoneyInput) Default(value int64) *MoneyInput {
	f.defaultVal = schema.Int(value)
	return f
}

// InWords displays the live amount written out in words underneath the input as the user types.
func (f *MoneyInput) InWords() *MoneyInput {
	f.inWords = true
	return f
}

// KeepOnCreateAnother retains this field's current value when resetting the create form after "Save and add another".
func (f *MoneyInput) KeepOnCreateAnother() *MoneyInput {
	f.setKeepOnCreateAnother()
	return f
}

func cloneInt64Ptr(p *int64) *int64 {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}
