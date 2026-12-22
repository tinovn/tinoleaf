package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// TextInput is a single-line text form field: NewTextInput(&p.Name).Required().
type TextInput struct {
	fieldBase
	input            schema.TextInputType
	maxLength        uint32
	mono             bool
	suffix           string
	noCharacterCount bool
}

// NewTextInput returns a single-line text field for a string or *string model field pointer.
// It panics when field is nil.
func NewTextInput[T TextValue](field *T) *TextInput {
	return buildTextInput(newFieldBase(field))
}

// NewInputText returns an untyped single-line text field for a custom action dialog.
func NewInputText(name, label string) *TextInput {
	return buildTextInput(newInputFieldBase(name, label))
}

func buildTextInput(base fieldBase) *TextInput {
	f := &TextInput{fieldBase: base}
	f.def.build = func(n nodeName) schema.Field {
		return schema.TextField{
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
			Input:               f.input,
			MaxLength:           int(f.maxLength),
			Mono:                f.mono,
			Suffix:              f.suffix,
			VNFormat:            f.def.vnFormat,
			PhoneE164:           f.def.phoneE164,
			NoCharacterCount:    f.noCharacterCount,
			KeepOnCreateAnother: f.def.keepOnCreateAnother,
		}
	}
	return f
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *TextInput) Label(label string) *TextInput {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *TextInput) Required() *TextInput {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *TextInput) Disabled() *TextInput {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// On save, values submitted for a locked field are ignored by the server.
func (f *TextInput) DisabledWhen(cond Condition) *TextInput {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *TextInput) VisibleWhen(cond Condition) *TextInput {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *TextInput) Hint(hint string) *TextInput {
	f.setHint(hint)
	return f
}

// Placeholder sets the placeholder text inside the input.
func (f *TextInput) Placeholder(placeholder string) *TextInput {
	f.setPlaceholder(placeholder)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *TextInput) ColumnSpanFull() *TextInput {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *TextInput) ColumnSpan(n int) *TextInput {
	f.setColumnSpan(n)
	return f
}

// Email selects an email input with email keyboard and autocomplete.
func (f *TextInput) Email() *TextInput {
	f.input = schema.TextInputEmail
	return f
}

// Tel selects a telephone input with a phone keyboard.
func (f *TextInput) Tel() *TextInput {
	f.input = schema.TextInputTel
	return f
}

// URL selects a URL input.
func (f *TextInput) URL() *TextInput {
	f.input = schema.TextInputURL
	return f
}

// MaxLength sets the maximum number of characters accepted by the input; keep it aligned with server rules.
func (f *TextInput) MaxLength(maxLength uint32) *TextInput {
	f.maxLength = maxLength
	return f
}

// Mono renders the input in a monospace font, for codes such as SKUs.
func (f *TextInput) Mono() *TextInput {
	f.mono = true
	return f
}

// Suffix sets text shown after the value, such as a unit or domain.
func (f *TextInput) Suffix(suffix string) *TextInput {
	f.suffix = suffix
	return f
}

// Default sets the initial value on the create form.
func (f *TextInput) Default(value string) *TextInput {
	f.defaultVal = schema.String(value)
	return f
}

// VNTaxCode validates and normalizes a Vietnamese tax identification number (10-digit enterprise,
// 13-digit branch, or 12-digit personal ID under Circular 86/2024/TT-BTC) on the server before saving.
func (f *TextInput) VNTaxCode() *TextInput {
	f.def.vnFormat = schema.VNTextFormatTaxCode
	return f
}

// VNEnterpriseTaxCode validates and normalizes an enterprise-only Vietnamese tax identification number
// (10-digit or 13-digit NNNNNNNNNN-MMM, rejecting 12-digit personal IDs).
func (f *TextInput) VNEnterpriseTaxCode() *TextInput {
	f.def.vnFormat = schema.VNTextFormatEnterpriseTaxCode
	return f
}

// VNIDCard validates and normalizes a 12-digit Vietnamese citizen ID (Căn cước / CCCD) on the server.
func (f *TextInput) VNIDCard() *TextInput {
	f.def.vnFormat = schema.VNTextFormatCCCD
	return f
}

// VNPhone validates and normalizes a Vietnamese mobile phone number (03/05/07/08/09, 10 local digits).
func (f *TextInput) VNPhone() *TextInput {
	f.def.vnFormat = schema.VNTextFormatPhone
	return f
}

// VNPhoneWithLandline validates and normalizes a Vietnamese mobile or fixed landline (02..., 11 local digits) phone number.
func (f *TextInput) VNPhoneWithLandline() *TextInput {
	f.def.vnFormat = schema.VNTextFormatPhoneWithLandline
	return f
}

// VNPhoneE164 stores validated Vietnamese phone numbers in E.164 format (+84901234567) instead of local 0901234567.
// Requires VNPhone() or VNPhoneWithLandline() (enforced by Panel.Register).
func (f *TextInput) VNPhoneE164() *TextInput {
	f.def.phoneE164 = true
	return f
}

// CharacterCount shows or hides the {count} / {max_length} counter when MaxLength is set. Default: true.
func (f *TextInput) CharacterCount(enabled bool) *TextInput {
	f.noCharacterCount = !enabled
	return f
}

// KeepOnCreateAnother retains this field's current value when resetting the create form after "Save and add another".
func (f *TextInput) KeepOnCreateAnother() *TextInput {
	f.setKeepOnCreateAnother()
	return f
}
