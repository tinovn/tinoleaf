package tinoleaf

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/tinovn/tinoleaf/go/schema"
)

const (
	maxRepeaterStringListItems = 100
	maxSafeJSInt               = 9007199254740991
)

// validateRepeaterSubField validates one visible, editable non-repeater sub-field inside a Repeater item.
// It returns (normalizedValue, keepInOutput, localizedErrorMessage).
func validateRepeaterSubField(locale Locale, sf compiledField, rawVal jsontext.Value, present bool) (jsontext.Value, bool, string) {
	switch node := sf.node.(type) {
	case schema.TextField:
		return validateRepeaterVNText(locale, sf.required, sf.label, node.MaxLength, node.VNFormat, node.PhoneE164, rawVal, present)
	case schema.TextareaField:
		return validateRepeaterText(locale, sf.required, node.MaxLength, rawVal, present)
	case schema.SelectField, schema.RadioField:
		return validateRepeaterChoice(locale, sf.required, sf.choices, rawVal, present)
	case schema.DateField:
		return validateRepeaterDate(locale, sf.required, rawVal, present)
	case schema.DatetimeField:
		return validateRepeaterDatetime(locale, sf.required, rawVal, present)
	case schema.NumberField:
		return validateRepeaterNumber(locale, sf.required, node.Min, node.Max, rawVal, present)
	case schema.MoneyField:
		return validateRepeaterMoney(locale, sf.required, node.Min, node.Max, rawVal, present)
	case schema.ToggleField:
		return validateRepeaterToggle(locale, sf.required, rawVal, present)
	case schema.TagsField:
		return validateRepeaterTags(locale, sf.required, node.MaxItems, node.MaxTagLength, rawVal, present)
	case schema.CheckboxListField, schema.MultiSelectField:
		return validateRepeaterStringChoices(locale, sf.required, sf.choices, rawVal, present)
	default:
		return nil, false, textRepeaterExpectedString.in(locale)
	}
}

func validateRepeaterVNText(locale Locale, required bool, label string, maxLen int, vnFmt schema.VNTextFormat, phoneE164 bool, rawVal jsontext.Value, present bool) (jsontext.Value, bool, string) {
	if vnFmt != "" && present && len(rawVal) > 0 && rawVal.Kind() == '"' {
		var s string
		if err := json.Unmarshal(rawVal, &s); err == nil && strings.TrimSpace(s) != "" {
			norm, err := normalizeVNText(vnFmt, phoneE164, s)
			if err != nil {
				return nil, false, vnErrorMessage(locale, vnFmt, label)
			}
			if maxLen > 0 && utf8.RuneCountInString(norm) > maxLen {
				return nil, false, repeaterMaxLength(locale, maxLen)
			}
			return marshalJSONString(norm), true, ""
		}
	}
	return validateRepeaterText(locale, required, maxLen, rawVal, present)
}

func validateRepeaterText(locale Locale, required bool, maxLen int, rawVal jsontext.Value, present bool) (jsontext.Value, bool, string) {
	if !present || len(rawVal) == 0 || rawVal.Kind() == 'n' {
		if required {
			return nil, false, textRepeaterRequiredField.in(locale)
		}
		if present {
			return jsontext.Value("null"), true, ""
		}
		return nil, false, ""
	}
	if rawVal.Kind() != '"' {
		return nil, false, textRepeaterExpectedString.in(locale)
	}
	var s string
	if err := json.Unmarshal(rawVal, &s); err != nil {
		return nil, false, textRepeaterExpectedString.in(locale)
	}
	if required && strings.TrimSpace(s) == "" {
		return nil, false, textRepeaterRequiredField.in(locale)
	}
	if maxLen > 0 && utf8.RuneCountInString(s) > maxLen {
		return nil, false, repeaterMaxLength(locale, maxLen)
	}
	return rawVal, true, ""
}

func validateRepeaterChoice(locale Locale, required bool, choices []string, rawVal jsontext.Value, present bool) (jsontext.Value, bool, string) {
	if !present || len(rawVal) == 0 || rawVal.Kind() == 'n' {
		if required {
			return nil, false, textRepeaterRequiredField.in(locale)
		}
		if present {
			return jsontext.Value("null"), true, ""
		}
		return nil, false, ""
	}
	if rawVal.Kind() != '"' {
		return nil, false, textRepeaterExpectedString.in(locale)
	}
	var s string
	if err := json.Unmarshal(rawVal, &s); err != nil {
		return nil, false, textRepeaterExpectedString.in(locale)
	}
	if strings.TrimSpace(s) == "" {
		if required {
			return nil, false, textRepeaterRequiredField.in(locale)
		}
		return jsontext.Value("null"), true, ""
	}
	if len(choices) > 0 && !slices.Contains(choices, s) {
		return nil, false, textChoiceNotAllowed.in(locale)
	}
	return rawVal, true, ""
}

func validateRepeaterDate(locale Locale, required bool, rawVal jsontext.Value, present bool) (jsontext.Value, bool, string) {
	if !present || len(rawVal) == 0 || rawVal.Kind() == 'n' {
		if required {
			return nil, false, textRepeaterRequiredField.in(locale)
		}
		if present {
			return jsontext.Value("null"), true, ""
		}
		return nil, false, ""
	}
	if rawVal.Kind() != '"' {
		return nil, false, textRepeaterExpectedString.in(locale)
	}
	var s string
	if err := json.Unmarshal(rawVal, &s); err != nil {
		return nil, false, textRepeaterExpectedString.in(locale)
	}
	if strings.TrimSpace(s) == "" {
		if required {
			return nil, false, textRepeaterRequiredField.in(locale)
		}
		return jsontext.Value("null"), true, ""
	}
	if len(s) != 10 {
		return nil, false, textRepeaterInvalidDate.in(locale)
	}
	parsed, err := time.Parse("2006-01-02", s)
	if err != nil || parsed.Format("2006-01-02") != s {
		return nil, false, textRepeaterInvalidDate.in(locale)
	}
	return rawVal, true, ""
}

func validateRepeaterDatetime(locale Locale, required bool, rawVal jsontext.Value, present bool) (jsontext.Value, bool, string) {
	if !present || len(rawVal) == 0 || rawVal.Kind() == 'n' {
		if required {
			return nil, false, textRepeaterRequiredField.in(locale)
		}
		if present {
			return jsontext.Value("null"), true, ""
		}
		return nil, false, ""
	}
	if rawVal.Kind() != '"' {
		return nil, false, textRepeaterExpectedString.in(locale)
	}
	var s string
	if err := json.Unmarshal(rawVal, &s); err != nil {
		return nil, false, textRepeaterExpectedString.in(locale)
	}
	if strings.TrimSpace(s) == "" {
		if required {
			return nil, false, textRepeaterRequiredField.in(locale)
		}
		return jsontext.Value("null"), true, ""
	}
	if _, err := time.Parse(time.RFC3339Nano, s); err != nil {
		return nil, false, textRepeaterInvalidDatetime.in(locale)
	}
	return rawVal, true, ""
}

func validateRepeaterNumber(locale Locale, required bool, minVal, maxVal *float64, rawVal jsontext.Value, present bool) (jsontext.Value, bool, string) {
	if !present || len(rawVal) == 0 || rawVal.Kind() == 'n' {
		if required {
			return nil, false, textRepeaterRequiredField.in(locale)
		}
		if present {
			return jsontext.Value("null"), true, ""
		}
		return nil, false, ""
	}
	if rawVal.Kind() != '0' {
		return nil, false, textRepeaterExpectedNumber.in(locale)
	}
	var n float64
	if err := json.Unmarshal(rawVal, &n); err != nil || math.IsNaN(n) || math.IsInf(n, 0) {
		return nil, false, textRepeaterExpectedNumber.in(locale)
	}
	if minVal != nil && n < *minVal {
		return nil, false, repeaterNumberMin(locale, *minVal)
	}
	if maxVal != nil && n > *maxVal {
		return nil, false, repeaterNumberMax(locale, *maxVal)
	}
	return rawVal, true, ""
}

func validateRepeaterMoney(locale Locale, required bool, minVal, maxVal *int64, rawVal jsontext.Value, present bool) (jsontext.Value, bool, string) {
	if !present || len(rawVal) == 0 || rawVal.Kind() == 'n' {
		if required {
			return nil, false, textRepeaterRequiredField.in(locale)
		}
		if present {
			return jsontext.Value("null"), true, ""
		}
		return nil, false, ""
	}
	if rawVal.Kind() != '0' {
		return nil, false, textRepeaterExpectedNumber.in(locale)
	}
	n, ok := parseExactSafeInt(rawVal)
	if !ok {
		return nil, false, textRepeaterExpectedInteger.in(locale)
	}
	if minVal != nil && n < *minVal {
		return nil, false, repeaterIntMin(locale, *minVal)
	}
	if maxVal != nil && n > *maxVal {
		return nil, false, repeaterIntMax(locale, *maxVal)
	}
	return jsontext.Value(strconv.FormatInt(n, 10)), true, ""
}

func parseExactSafeInt(raw jsontext.Value) (int64, bool) {
	if n, err := strconv.ParseInt(string(raw), 10, 64); err == nil {
		return n, n >= -maxSafeJSInt && n <= maxSafeJSInt
	}
	var f float64
	if err := json.Unmarshal(raw, &f); err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
		return 0, false
	}
	if math.Trunc(f) != f || f < -maxSafeJSInt || f > maxSafeJSInt {
		return 0, false
	}
	return int64(f), true
}

func validateRepeaterToggle(locale Locale, required bool, rawVal jsontext.Value, present bool) (jsontext.Value, bool, string) {
	if !present || len(rawVal) == 0 || rawVal.Kind() == 'n' {
		if required {
			return nil, false, textRepeaterRequiredField.in(locale)
		}
		if present {
			return jsontext.Value("null"), true, ""
		}
		return nil, false, ""
	}
	if rawVal.Kind() != 't' && rawVal.Kind() != 'f' {
		return nil, false, textRepeaterExpectedBool.in(locale)
	}
	return rawVal, true, ""
}

func parseStrictStringArray(rawVal jsontext.Value) ([]string, bool) {
	if rawVal.Kind() != '[' {
		return nil, false
	}
	var elems []jsontext.Value
	if err := json.Unmarshal(rawVal, &elems); err != nil {
		return nil, false
	}
	out := make([]string, 0, len(elems))
	for _, e := range elems {
		if e.Kind() != '"' {
			return nil, false
		}
		var s string
		if err := json.Unmarshal(e, &s); err != nil {
			return nil, false
		}
		out = append(out, s)
	}
	return out, true
}

func validateRepeaterTags(locale Locale, required bool, maxItems, maxTagLen int, rawVal jsontext.Value, present bool) (jsontext.Value, bool, string) {
	if !present {
		if required {
			return nil, false, textRepeaterRequiredField.in(locale)
		}
		return nil, false, ""
	}
	tags, ok := parseStrictStringArray(rawVal)
	if !ok {
		return nil, false, textRepeaterExpectedStringArray.in(locale)
	}
	if required && len(tags) == 0 {
		return nil, false, textRepeaterRequiredField.in(locale)
	}
	limit := maxRepeaterStringListItems
	if maxItems > 0 && maxItems < limit {
		limit = maxItems
	}
	if len(tags) > limit {
		return nil, false, repeaterMaxTags(locale, limit)
	}
	if maxTagLen > 0 {
		for _, tag := range tags {
			if utf8.RuneCountInString(tag) > maxTagLen {
				return nil, false, repeaterMaxTagLength(locale, maxTagLen)
			}
		}
	}
	b, _ := json.Marshal(tags)
	return jsontext.Value(b), true, ""
}

func validateRepeaterStringChoices(locale Locale, required bool, choices []string, rawVal jsontext.Value, present bool) (jsontext.Value, bool, string) {
	if !present {
		if required {
			return nil, false, textRepeaterRequiredField.in(locale)
		}
		return nil, false, ""
	}
	vals, ok := parseStrictStringArray(rawVal)
	if !ok {
		return nil, false, textRepeaterExpectedStringArray.in(locale)
	}
	if required && len(vals) == 0 {
		return nil, false, textRepeaterRequiredField.in(locale)
	}
	if len(vals) > maxRepeaterStringListItems {
		return nil, false, repeaterMaxTags(locale, maxRepeaterStringListItems)
	}
	if len(choices) > 0 {
		for _, v := range vals {
			if !slices.Contains(choices, v) {
				return nil, false, textChoiceNotAllowed.in(locale)
			}
		}
	}
	b, _ := json.Marshal(vals)
	return jsontext.Value(b), true, ""
}
