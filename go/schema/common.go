package schema

import (
	"bytes"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"io"
	"math"
	"strconv"
	"strings"
)

// Locale is the language of the panel.
type Locale string

const (
	// LocaleVi is Vietnamese.
	LocaleVi Locale = "vi"
	// LocaleEn is English.
	LocaleEn Locale = "en"
)

// Color is a semantic color mapped to a palette by the renderer.
type Color string

const (
	// ColorSuccess indicates a positive or completed state.
	ColorSuccess Color = "success"
	// ColorWarning indicates a cautionary state.
	ColorWarning Color = "warning"
	// ColorDanger indicates an error or destructive state.
	ColorDanger Color = "danger"
	// ColorInfo indicates an informational state.
	ColorInfo Color = "info"
	// ColorNeutral indicates a neutral state.
	ColorNeutral Color = "neutral"
)

// AllColors returns every allowed Color in schema order.
func AllColors() []Color {
	return []Color{
		ColorSuccess,
		ColorWarning,
		ColorDanger,
		ColorInfo,
		ColorNeutral,
	}
}

// Icon is a two-layer icon of Tino Design System v2.
type Icon string

const (
	// IconActivity is the activity icon.
	IconActivity Icon = "activity"
	// IconBadge is the badge icon.
	IconBadge Icon = "badge"
	// IconBars is the bars icon.
	IconBars Icon = "bars"
	// IconBell is the bell icon.
	IconBell Icon = "bell"
	// IconBlocks is the blocks icon.
	IconBlocks Icon = "blocks"
	// IconBolt is the bolt icon.
	IconBolt Icon = "bolt"
	// IconBot is the bot icon.
	IconBot Icon = "bot"
	// IconCalendar is the calendar icon.
	IconCalendar Icon = "calendar"
	// IconCard is the card icon.
	IconCard Icon = "card"
	// IconChat is the chat icon.
	IconChat Icon = "chat"
	// IconCheck is the check icon.
	IconCheck Icon = "check"
	// IconClipboard is the clipboard icon.
	IconClipboard Icon = "clipboard"
	// IconClock is the clock icon.
	IconClock Icon = "clock"
	// IconCode is the code icon.
	IconCode Icon = "code"
	// IconCoins is the coins icon.
	IconCoins Icon = "coins"
	// IconCpu is the cpu icon.
	IconCpu Icon = "cpu"
	// IconCrown is the crown icon.
	IconCrown Icon = "crown"
	// IconCube is the cube icon.
	IconCube Icon = "cube"
	// IconDoc is the doc icon.
	IconDoc Icon = "doc"
	// IconFilter is the filter icon.
	IconFilter Icon = "filter"
	// IconFlag is the flag icon.
	IconFlag Icon = "flag"
	// IconFlow is the flow icon.
	IconFlow Icon = "flow"
	// IconGauge is the gauge icon.
	IconGauge Icon = "gauge"
	// IconGear is the gear icon.
	IconGear Icon = "gear"
	// IconGlobe is the globe icon.
	IconGlobe Icon = "globe"
	// IconGrid is the grid icon.
	IconGrid Icon = "grid"
	// IconHelp is the help icon.
	IconHelp Icon = "help"
	// IconHourglass is the hourglass icon.
	IconHourglass Icon = "hourglass"
	// IconInbox is the inbox icon.
	IconInbox Icon = "inbox"
	// IconKey is the key icon.
	IconKey Icon = "key"
	// IconLayers is the layers icon.
	IconLayers Icon = "layers"
	// IconList is the list icon.
	IconList Icon = "list"
	// IconLock is the lock icon.
	IconLock Icon = "lock"
	// IconMail is the mail icon.
	IconMail Icon = "mail"
	// IconMoon is the moon icon.
	IconMoon Icon = "moon"
	// IconPie is the pie icon.
	IconPie Icon = "pie"
	// IconPlug is the plug icon.
	IconPlug Icon = "plug"
	// IconRadar is the radar icon.
	IconRadar Icon = "radar"
	// IconSend is the send icon.
	IconSend Icon = "send"
	// IconServer is the server icon.
	IconServer Icon = "server"
	// IconShield is the shield icon.
	IconShield Icon = "shield"
	// IconSliders is the sliders icon.
	IconSliders Icon = "sliders"
	// IconSun is the sun icon.
	IconSun Icon = "sun"
	// IconTag is the tag icon.
	IconTag Icon = "tag"
	// IconTemplate is the template icon.
	IconTemplate Icon = "template"
	// IconUser is the user icon.
	IconUser Icon = "user"
	// IconUsers is the users icon.
	IconUsers Icon = "users"
	// IconWarning is the warning icon.
	IconWarning Icon = "warning"
)

// AllIcons returns every allowed Icon in schema order.
func AllIcons() []Icon {
	return []Icon{
		IconActivity,
		IconBadge,
		IconBars,
		IconBell,
		IconBlocks,
		IconBolt,
		IconBot,
		IconCalendar,
		IconCard,
		IconChat,
		IconCheck,
		IconClipboard,
		IconClock,
		IconCode,
		IconCoins,
		IconCpu,
		IconCrown,
		IconCube,
		IconDoc,
		IconFilter,
		IconFlag,
		IconFlow,
		IconGauge,
		IconGear,
		IconGlobe,
		IconGrid,
		IconHelp,
		IconHourglass,
		IconInbox,
		IconKey,
		IconLayers,
		IconList,
		IconLock,
		IconMail,
		IconMoon,
		IconPie,
		IconPlug,
		IconRadar,
		IconSend,
		IconServer,
		IconShield,
		IconSliders,
		IconSun,
		IconTag,
		IconTemplate,
		IconUser,
		IconUsers,
		IconWarning,
	}
}

// Breakpoint hides a table column below a viewport width: md = 768 px, lg = 1024 px, xl = 1280 px.
type Breakpoint string

const (
	// BreakpointMd hides the column below 768 px.
	BreakpointMd Breakpoint = "md"
	// BreakpointLg hides the column below 1024 px.
	BreakpointLg Breakpoint = "lg"
	// BreakpointXl hides the column of a table below 1280 px (schema/v1 1.25). It stays on the cards that phones show
	// below 768 px, and shows again for a user who turns it on in the column menu.
	BreakpointXl Breakpoint = "xl"
)

// Choice is one selectable option of a select field or select filter.
type Choice struct {
	Value string `json:"value"`
	Label string `json:"label"`
}

// ChoiceWithDescription is one selectable option with an optional helper description, icon, and semantic color.
type ChoiceWithDescription struct {
	Value       string `json:"value"`
	Label       string `json:"label"`
	Description string `json:"description,omitempty"`
	Icon        Icon   `json:"icon,omitempty"`
	Color       Color  `json:"color,omitempty"`
}

// Scalar holds a single record cell or field value: a JSON string, number,
// boolean, or null. Numbers keep their exact JSON digits without float64 rounding.
// The zero Scalar is unset (omitted by omitzero) and marshals as null when written directly.
type Scalar struct {
	raw string
}

// String returns a Scalar holding a JSON string.
func String(s string) Scalar {
	b, err := jsontext.AppendQuote(nil, s)
	if err != nil {
		return Scalar{raw: "\x00invalid-utf8"}
	}
	return Scalar{raw: string(b)}
}

// Int returns a Scalar holding an exact base-10 integer.
func Int(n int64) Scalar {
	return Scalar{raw: strconv.FormatInt(n, 10)}
}

// Float returns a Scalar holding a finite floating-point number.
// Non-finite values (NaN, Inf) fail when marshaled to JSON.
func Float(f float64) Scalar {
	if math.IsNaN(f) || math.IsInf(f, 0) {
		return Scalar{raw: strconv.FormatFloat(f, 'g', -1, 64)}
	}
	return Scalar{raw: string(jsontext.AppendFloat(nil, f, 64))}
}

// Bool returns a Scalar holding a JSON boolean.
func Bool(b bool) Scalar {
	if b {
		return Scalar{raw: "true"}
	}
	return Scalar{raw: "false"}
}

// Null returns a Scalar holding JSON null.
func Null() Scalar {
	return Scalar{raw: "null"}
}

// IsZero reports whether the Scalar is unset (the zero Go value, distinct from Null()).
func (s Scalar) IsZero() bool {
	return s.raw == ""
}

// IsNull reports whether the Scalar is unset or JSON null.
func (s Scalar) IsNull() bool {
	return s.raw == "" || s.raw == "null"
}

// Raw returns the raw JSON bytes of the Scalar, or "null" when unset.
func (s Scalar) Raw() jsontext.Value {
	if s.raw == "" {
		return jsontext.Value("null")
	}
	return jsontext.Value(s.raw)
}

// Kind returns the JSON kind of the Scalar ('"', '0', 't', 'f', or 'n').
func (s Scalar) Kind() jsontext.Kind {
	return s.Raw().Kind()
}

// MarshalJSONTo writes the Scalar to enc.
func (s Scalar) MarshalJSONTo(enc *jsontext.Encoder) error {
	if s.raw == "" {
		return enc.WriteToken(jsontext.Null)
	}
	return enc.WriteValue(jsontext.Value(s.raw))
}

// UnmarshalJSONFrom reads one JSON scalar value from dec, rejecting objects and arrays.
func (s *Scalar) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	val, err := dec.ReadValue()
	if err != nil {
		return err
	}
	switch val.Kind() {
	case 'n', 'f', 't', '"', '0':
		s.raw = string(val)
		return nil
	default:
		return fmt.Errorf("schema: Scalar must be a string, number, boolean, or null; got %v", val.Kind())
	}
}

// FieldValue returns s wrapped as a FieldValue.
func (s Scalar) FieldValue() FieldValue {
	return FieldValue{raw: s.raw}
}

// RepeaterItem is one item of a repeater field value: sub-field names (plus optional
// server-owned item_key and lock_field) mapped to FieldValue (scalars, string arrays,
// or nested repeater item arrays).
type RepeaterItem map[string]FieldValue

// FieldValue holds a form field value: a Scalar (string, number, boolean, or null),
// a JSON array of strings, or a JSON array of RepeaterItem objects. Numbers keep their
// exact JSON digits without float64 rounding.
// The zero FieldValue is unset (omitted by omitzero) and marshals as null when written directly.
type FieldValue struct {
	raw string
}

// ScalarValue wraps a Scalar as a FieldValue.
func ScalarValue(s Scalar) FieldValue {
	return FieldValue{raw: s.raw}
}

// Strings returns a FieldValue holding a JSON array of strings.
func Strings(items []string) FieldValue {
	if items == nil {
		items = []string{}
	}
	b, err := json.Marshal(items)
	if err != nil {
		return FieldValue{raw: "\x00invalid-utf8"}
	}
	return FieldValue{raw: string(b)}
}

// RepeaterItems returns a FieldValue holding a JSON array of RepeaterItem objects.
func RepeaterItems(items []RepeaterItem) FieldValue {
	if items == nil {
		items = []RepeaterItem{}
	}
	b, err := json.Marshal(items)
	if err != nil {
		return FieldValue{raw: "\x00invalid-utf8"}
	}
	return FieldValue{raw: string(b)}
}

// IsZero reports whether the FieldValue is unset (the zero Go value, distinct from Null()).
func (v FieldValue) IsZero() bool {
	return v.raw == ""
}

// IsNull reports whether the FieldValue is unset or JSON null.
func (v FieldValue) IsNull() bool {
	return v.raw == "" || v.raw == "null"
}

// IsArray reports whether the FieldValue holds a JSON array (of strings or RepeaterItem objects).
func (v FieldValue) IsArray() bool {
	return len(v.raw) > 0 && v.raw[0] == '['
}

// Raw returns the raw JSON bytes of the FieldValue, or "null" when unset.
func (v FieldValue) Raw() jsontext.Value {
	if v.raw == "" {
		return jsontext.Value("null")
	}
	return jsontext.Value(v.raw)
}

// Kind returns the JSON kind of the FieldValue ('"', '0', 't', 'f', 'n', or '[').
func (v FieldValue) Kind() jsontext.Kind {
	return v.Raw().Kind()
}

// AsScalar returns the underlying Scalar when v is not an array.
func (v FieldValue) AsScalar() (Scalar, bool) {
	if v.IsArray() {
		return Scalar{}, false
	}
	return Scalar{raw: v.raw}, true
}

// AsStrings decodes the string slice when v holds a JSON array of strings (or an empty array).
func (v FieldValue) AsStrings() ([]string, bool) {
	if !v.IsArray() {
		return nil, false
	}
	var out []string
	if err := json.Unmarshal([]byte(v.raw), &out); err != nil {
		return nil, false
	}
	return out, true
}

// AsRepeaterItems decodes the repeater item slice when v holds a JSON array of objects (or an empty array).
func (v FieldValue) AsRepeaterItems() ([]RepeaterItem, bool) {
	if !v.IsArray() {
		return nil, false
	}
	dec := jsontext.NewDecoder(strings.NewReader(v.raw))
	tok, err := dec.ReadToken()
	if err != nil || tok.Kind() != '[' {
		return nil, false
	}
	if dec.PeekKind() == ']' {
		return []RepeaterItem{}, true
	}
	if dec.PeekKind() != '{' {
		return nil, false
	}
	var out []RepeaterItem
	if err := json.Unmarshal([]byte(v.raw), &out); err != nil {
		return nil, false
	}
	return out, true
}

// MarshalJSONTo writes the FieldValue to enc.
func (v FieldValue) MarshalJSONTo(enc *jsontext.Encoder) error {
	if v.raw == "" {
		return enc.WriteToken(jsontext.Null)
	}
	return enc.WriteValue(jsontext.Value(v.raw))
}

// UnmarshalJSONFrom reads a JSON scalar, string array, or RepeaterItem array from dec,
// rejecting bare objects and arrays with invalid or mixed element kinds.
func (v *FieldValue) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	val, err := dec.ReadValue()
	if err != nil {
		return err
	}
	switch val.Kind() {
	case 'n', 'f', 't', '"', '0':
		v.raw = string(val)
		return nil
	case '[':
		if err := validateFieldValueArray(val); err != nil {
			return err
		}
		v.raw = string(val)
		return nil
	default:
		return fmt.Errorf("schema: FieldValue must be a scalar, string array, or repeater array; got %v", val.Kind())
	}
}

func validateFieldValueArray(raw jsontext.Value) error {
	dec := jsontext.NewDecoder(bytes.NewReader(raw))
	tok, err := dec.ReadToken()
	if err != nil {
		return err
	}
	if tok.Kind() != '[' {
		return fmt.Errorf("schema: expected JSON array, got %v", tok.Kind())
	}
	if dec.PeekKind() == ']' {
		return nil
	}
	switch dec.PeekKind() {
	case '"':
		for dec.PeekKind() != ']' {
			if dec.PeekKind() != '"' {
				return fmt.Errorf("schema: FieldValue string array cannot contain %v", dec.PeekKind())
			}
			if _, err := dec.ReadToken(); err != nil {
				return err
			}
		}
		return nil
	case '{':
		for dec.PeekKind() != ']' {
			if dec.PeekKind() != '{' {
				return fmt.Errorf("schema: FieldValue repeater array must contain only objects, got %v", dec.PeekKind())
			}
			var item RepeaterItem
			if err := json.UnmarshalDecode(dec, &item); err != nil {
				return fmt.Errorf("schema: invalid RepeaterItem: %w", err)
			}
		}
		return nil
	default:
		return fmt.Errorf("schema: FieldValue array must contain only strings or RepeaterItem objects, got %v", dec.PeekKind())
	}
}

// marshalTagged writes a concrete tagged-union node with its "type" field first.
func marshalTagged[T any](enc *jsontext.Encoder, typ string, body T) error {
	return json.MarshalEncode(enc, struct {
		Type string `json:"type"`
		Body T      `json:",embed"`
	}{
		Type: typ,
		Body: body,
	})
}

// unmarshalTagged reads a concrete tagged-union node and verifies its "type" field.
func unmarshalTagged[T any](dec *jsontext.Decoder, want string, dst *T) error {
	w := struct {
		Type string `json:"type"`
		Body T      `json:",embed"`
	}{
		Body: *dst,
	}
	if err := json.UnmarshalDecode(dec, &w); err != nil {
		return err
	}
	if w.Type != want {
		return fmt.Errorf("schema: unexpected type %q, want %q", w.Type, want)
	}
	*dst = w.Body
	return nil
}

// unmarshalTaggedSlice reads a JSON array of tagged-union elements using decodeItem.
func unmarshalTaggedSlice[T any](dec *jsontext.Decoder, kind string, decodeItem func(jsontext.Value, json.Options) (T, error)) ([]T, error) {
	if dec.PeekKind() == 'n' {
		if _, err := dec.ReadToken(); err != nil {
			return nil, err
		}
		return nil, nil
	}
	tok, err := dec.ReadToken()
	if err != nil {
		return nil, err
	}
	if tok.Kind() != '[' {
		return nil, fmt.Errorf("schema: expected JSON array for %s, got %v", kind, tok.Kind())
	}
	opts := dec.Options()
	out := make([]T, 0)
	for dec.PeekKind() != ']' {
		raw, err := dec.ReadValue()
		if err != nil {
			return nil, err
		}
		item, err := decodeItem(raw, opts)
		if err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	if _, err := dec.ReadToken(); err != nil {
		return nil, err
	}
	return out, nil
}

// peekNodeType extracts the "type" string field from a JSON object value.
func peekNodeType(raw jsontext.Value, kind string) (string, error) {
	var head struct {
		Type string `json:"type"`
	}
	if err := json.Unmarshal(raw, &head); err != nil {
		return "", fmt.Errorf("schema: invalid %s node: %w", kind, err)
	}
	if head.Type == "" {
		return "", fmt.Errorf("schema: %s node is missing \"type\"", kind)
	}
	return head.Type, nil
}

// scanObjectNulls scans top-level members of a JSON object and returns the set
// of present keys and the subset whose value is JSON null.
func scanObjectNulls(raw jsontext.Value) (present map[string]bool, nulls map[string]bool, err error) {
	dec := jsontext.NewDecoder(bytes.NewReader(raw))
	tok, err := dec.ReadToken()
	if err != nil {
		return nil, nil, err
	}
	if tok.Kind() != '{' {
		return nil, nil, nil
	}
	present = make(map[string]bool)
	nulls = make(map[string]bool)
	for dec.PeekKind() != '}' {
		kTok, err := dec.ReadToken()
		if err != nil {
			if err == io.EOF {
				break
			}
			return nil, nil, err
		}
		key := kTok.String()
		present[key] = true
		if dec.PeekKind() == 'n' {
			nulls[key] = true
		}
		if err := dec.SkipValue(); err != nil {
			return nil, nil, err
		}
	}
	return present, nulls, nil
}
