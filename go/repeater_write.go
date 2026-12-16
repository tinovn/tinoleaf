package tinoleaf

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"strconv"
	"strings"

	"go.laravel.com/validation"
)

const defaultMaxRepeaterItems = 200

type heldRepeaterItem struct {
	index               int
	key                 string
	raw                 map[string]jsontext.Value
	locked              bool
	hasLockedDescendant bool
}

type parsedRepeaterElem struct {
	idx     int
	rawMap  map[string]jsontext.Value
	key     string
	matched *heldRepeaterItem
	locked  bool
}

// normalizeRepeaterLevel enforces the 8 server-side Repeater rules recursively for one nesting level:
// shape, item count, item_key matching, server-owned lock_field, locked-item removal guard,
// sub-field visible_when/disabled_when, visible sub-field validation, and recursive child repeaters.
func normalizeRepeaterLevel(
	locale Locale,
	rep *compiledRepeater,
	required bool,
	submitted jsontext.Value,
	heldRaw jsontext.Value,
	isUpdate bool,
	errorPrefix string,
	fieldPath string,
	skipped map[string]bool,
) (jsontext.Value, validation.Errors) {
	var errs validation.Errors
	errPath := errorPrefix + fieldPath

	// Parse stored items when updating so existing items can be matched by item_key and locks enforced.
	var heldItems []heldRepeaterItem
	var heldByKey map[string]heldRepeaterItem
	if isUpdate {
		heldItems, heldByKey = parseHeldRepeaterItems(rep, heldRaw)
	}

	// Rule 1 (outer shape): array of objects, or null (null = empty array).
	var rawItems []jsontext.Value
	if len(submitted) == 0 || submitted.Kind() == 'n' {
		rawItems = nil
	} else if submitted.Kind() != '[' {
		errs.Add(errPath, textRepeaterMustBeArray.in(locale))
		return nil, errs
	} else if err := json.Unmarshal(submitted, &rawItems); err != nil {
		errs.Add(errPath, textRepeaterMustBeArray.in(locale))
		return nil, errs
	}

	// Rule 2 (item count): max_items (default 200), min_items, required (>= 1).
	maxItems := rep.maxItems
	if maxItems <= 0 {
		maxItems = defaultMaxRepeaterItems
	}
	if len(rawItems) > maxItems {
		errs.Add(errPath, repeaterMaxItems(locale, maxItems))
		return nil, errs
	}
	minItems := 0
	if rep.minItems != nil {
		minItems = *rep.minItems
	}
	if required && minItems < 1 {
		minItems = 1
	}
	if len(rawItems) < minItems {
		errs.Add(errPath, repeaterMinItems(locale, minItems))
	}

	// Rule 3 (item_key) & Rule 4 (server-owned lock_field).
	seenKeys := make(map[string]bool, len(rawItems))
	matchedKeys := make(map[string]bool, len(rawItems))
	elems := make([]parsedRepeaterElem, 0, len(rawItems))

	for i, elemRaw := range rawItems {
		elemErrPath := fmt.Sprintf("%s.%d", errPath, i)
		if elemRaw.Kind() != '{' {
			errs.Add(elemErrPath, textRepeaterItemMustBeObject.in(locale))
			continue
		}
		var obj map[string]jsontext.Value
		if err := json.Unmarshal(elemRaw, &obj); err != nil {
			errs.Add(elemErrPath, textRepeaterItemMustBeObject.in(locale))
			continue
		}
		if obj == nil {
			obj = map[string]jsontext.Value{}
		}

		var key string
		var matched *heldRepeaterItem
		if rep.itemKey != "" {
			if rawKey, hasKey := obj[rep.itemKey]; hasKey && len(rawKey) > 0 && rawKey.Kind() != 'n' {
				if rawKey.Kind() != '"' {
					errs.Add(elemErrPath+"."+rep.itemKey, textRepeaterExpectedString.in(locale))
					continue
				}
				var k string
				if err := json.Unmarshal(rawKey, &k); err != nil {
					errs.Add(elemErrPath+"."+rep.itemKey, textRepeaterExpectedString.in(locale))
					continue
				}
				if k != "" {
					if seenKeys[k] {
						errs.Add(elemErrPath, textRepeaterDuplicateKey.in(locale))
						continue
					}
					seenKeys[k] = true
					if isUpdate {
						if h, ok := heldByKey[k]; ok {
							hCopy := h
							matched = &hCopy
							key = k
							matchedKeys[k] = true
						}
					}
				}
			}
		}

		locked := false
		if matched != nil {
			locked = matched.locked
		}
		elems = append(elems, parsedRepeaterElem{
			idx:     i,
			rawMap:  obj,
			key:     key,
			matched: matched,
			locked:  locked,
		})
	}

	// Rule 5 (locked removal guard): on update, every stored item that is locked or contains a locked
	// child item must still appear at the same level and under the same parent by item_key.
	if isUpdate {
		for _, h := range heldItems {
			if !h.locked && !h.hasLockedDescendant {
				continue
			}
			if h.key == "" || !matchedKeys[h.key] {
				lbl := itemDisplayLabel(rep, h.raw, h.index)
				errs.Add(errPath, repeaterLockedCannotRemove(locale, lbl))
			}
		}
	}

	// Rules 1 (sub-field types & unknown-key stripping), 6 (visible_when/disabled_when), 7 (validation).
	outItems := make([]map[string]jsontext.Value, 0, len(elems))
	for _, elem := range elems {
		elemFieldPath := fmt.Sprintf("%s.%d", fieldPath, elem.idx)
		outObj, itemErrs := normalizeRepeaterItem(locale, rep, elem, errorPrefix, elemFieldPath, skipped)
		errs = append(errs, itemErrs...)
		outItems = append(outItems, outObj)
	}

	if len(errs) > 0 {
		return nil, errs
	}
	encoded, err := json.Marshal(outItems, json.Deterministic(true))
	if err != nil {
		errs.Add(errPath, textRepeaterMustBeArray.in(locale))
		return nil, errs
	}
	return jsontext.Value(encoded), nil
}

func normalizeRepeaterItem(
	locale Locale,
	rep *compiledRepeater,
	elem parsedRepeaterElem,
	errorPrefix string,
	elemFieldPath string,
	skipped map[string]bool,
) (map[string]jsontext.Value, validation.Errors) {
	var errs validation.Errors

	// Build condition state: stored (existing) or default (new), overlaid by submitted non-disabled values.
	state := make(map[string]jsontext.Value, len(rep.fields)+2)
	if rep.itemKey != "" {
		if elem.key != "" {
			state[rep.itemKey] = marshalJSONString(elem.key)
		} else {
			state[rep.itemKey] = jsontext.Value("null")
		}
	}
	if rep.lockField != "" {
		if elem.locked {
			state[rep.lockField] = jsontext.Value("true")
		} else {
			state[rep.lockField] = jsontext.Value("false")
		}
	}
	for _, sf := range rep.fields {
		if elem.matched != nil {
			if oldVal, ok := elem.matched.raw[sf.name]; ok && len(oldVal) > 0 {
				state[sf.name] = oldVal
			} else {
				state[sf.name] = jsontext.Value("null")
			}
		} else if def, ok := fieldDefaultJSON(sf.node); ok {
			state[sf.name] = def
		} else {
			state[sf.name] = jsontext.Value("null")
		}
	}
	for _, sf := range rep.fields {
		if sf.disabled {
			continue
		}
		if rawVal, ok := elem.rawMap[sf.name]; ok {
			state[sf.name] = submittedStateValue(sf, rawVal)
		}
	}

	hidden := evalVisibility(rep.fields, state)

	outObj := make(map[string]jsontext.Value, len(rep.fields)+2)
	if rep.itemKey != "" && elem.key != "" {
		outObj[rep.itemKey] = marshalJSONString(elem.key)
	}
	if rep.lockField != "" {
		if elem.locked {
			outObj[rep.lockField] = jsontext.Value("true")
		} else {
			outObj[rep.lockField] = jsontext.Value("false")
		}
	}

	for _, sf := range rep.fields {
		subFieldPath := elemFieldPath + "." + sf.name
		subErrPath := errorPrefix + subFieldPath
		if hidden[sf.name] {
			if skipped != nil {
				skipped[subFieldPath] = true
			}
			// Hidden sub-fields are omitted from the saved item.
			// Prevent hiding a nested repeater from discarding any locked child item.
			if sf.repeater != nil && elem.matched != nil {
				if lbl, found := firstLockedItemLabel(sf.repeater, elem.matched.raw[sf.name]); found {
					errs.Add(subErrPath, repeaterLockedCannotRemove(locale, lbl))
				}
			}
			continue
		}

		isLocked := sf.disabled || (sf.disabledWhen != nil && evaluateCondition(sf.disabledWhen, state))
		if isLocked {
			if skipped != nil {
				skipped[subFieldPath] = true
			}
			if elem.matched != nil {
				if oldVal, ok := elem.matched.raw[sf.name]; ok && len(oldVal) > 0 {
					outObj[sf.name] = oldVal
				}
			} else if def, ok := fieldDefaultJSON(sf.node); ok {
				outObj[sf.name] = def
			}
			continue
		}

		rawVal, present := elem.rawMap[sf.name]
		if sf.repeater != nil {
			var heldChildRaw jsontext.Value
			if elem.matched != nil {
				heldChildRaw = elem.matched.raw[sf.name]
			}
			if !present {
				rawVal = jsontext.Value("null")
			}
			childNorm, childErrs := normalizeRepeaterLevel(
				locale, sf.repeater, sf.required, rawVal, heldChildRaw, elem.matched != nil, errorPrefix, subFieldPath, skipped,
			)
			errs = append(errs, childErrs...)
			if len(childErrs) == 0 {
				outObj[sf.name] = childNorm
			}
			continue
		}

		normVal, keep, fieldErr := validateRepeaterSubField(locale, sf, rawVal, present)
		if fieldErr != "" {
			errs.Add(subErrPath, fieldErr)
			continue
		}
		if keep {
			outObj[sf.name] = normVal
		}
	}

	return outObj, errs
}

func parseHeldRepeaterItems(rep *compiledRepeater, heldRaw jsontext.Value) ([]heldRepeaterItem, map[string]heldRepeaterItem) {
	if len(heldRaw) == 0 || heldRaw.Kind() != '[' {
		return nil, nil
	}
	var rawObjs []map[string]jsontext.Value
	if err := json.Unmarshal(heldRaw, &rawObjs); err != nil {
		return nil, nil
	}
	items := make([]heldRepeaterItem, 0, len(rawObjs))
	byKey := make(map[string]heldRepeaterItem, len(rawObjs))
	for i, obj := range rawObjs {
		if obj == nil {
			continue
		}
		var key string
		if rep.itemKey != "" {
			if rawK, ok := obj[rep.itemKey]; ok && rawK.Kind() == '"' {
				_ = json.Unmarshal(rawK, &key)
			}
		}
		item := heldRepeaterItem{
			index:               i,
			key:                 key,
			raw:                 obj,
			locked:              isStoredItemLocked(rep, obj),
			hasLockedDescendant: storedItemHasLockedDescendant(rep, obj),
		}
		items = append(items, item)
		if key != "" {
			byKey[key] = item
		}
	}
	return items, byKey
}

func isStoredItemLocked(rep *compiledRepeater, obj map[string]jsontext.Value) bool {
	if rep.lockField == "" {
		return false
	}
	raw, ok := obj[rep.lockField]
	return ok && raw.Kind() == 't'
}

func storedItemHasLockedDescendant(rep *compiledRepeater, obj map[string]jsontext.Value) bool {
	for _, sf := range rep.fields {
		if sf.repeater == nil {
			continue
		}
		if _, found := firstLockedItemLabel(sf.repeater, obj[sf.name]); found {
			return true
		}
	}
	return false
}

func firstLockedItemLabel(rep *compiledRepeater, raw jsontext.Value) (string, bool) {
	if len(raw) == 0 || raw.Kind() != '[' {
		return "", false
	}
	var objs []map[string]jsontext.Value
	if err := json.Unmarshal(raw, &objs); err != nil {
		return "", false
	}
	for i, obj := range objs {
		if obj == nil {
			continue
		}
		if isStoredItemLocked(rep, obj) || storedItemHasLockedDescendant(rep, obj) {
			return itemDisplayLabel(rep, obj, i), true
		}
	}
	return "", false
}

func itemDisplayLabel(rep *compiledRepeater, obj map[string]jsontext.Value, idx int) string {
	if rep.itemLabel != "" {
		if raw, ok := obj[rep.itemLabel]; ok && len(raw) > 0 && raw.Kind() != 'n' {
			if s := strings.TrimSpace(rawScalarDisplay(raw)); s != "" {
				return s
			}
		}
	}
	if rep.itemKey != "" {
		if raw, ok := obj[rep.itemKey]; ok && raw.Kind() == '"' {
			var k string
			if err := json.Unmarshal(raw, &k); err == nil && strings.TrimSpace(k) != "" {
				return strings.TrimSpace(k)
			}
		}
	}
	return "#" + strconv.Itoa(idx+1)
}

func rawScalarDisplay(raw jsontext.Value) string {
	switch raw.Kind() {
	case '"':
		var s string
		if err := json.Unmarshal(raw, &s); err == nil {
			return s
		}
		return ""
	case '0', 't', 'f':
		return string(raw)
	default:
		return ""
	}
}

func marshalJSONString(s string) jsontext.Value {
	b, _ := jsontext.AppendQuote(nil, s)
	return jsontext.Value(b)
}
