package tinoleaf

import (
	"bytes"
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"io"
	"math"
	"net/http"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"go.laravel.com/db"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

const maxSafeMoney int64 = 9_007_199_254_740_991

// editableColumnsForRow returns the column names that may be edited inline on one resource list row.
// Empty when !canUpdate, trashed, or every .Editable() column is hidden or locked by VisibleWhen /
// DisabledWhen on record's current state.
func editableColumnsForRow[M any](
	columns []compiledColumn,
	form *compiledForm,
	record *M,
	canUpdate bool,
	trashed bool,
) []string {
	if !canUpdate || trashed || form == nil || record == nil {
		return nil
	}
	hasEditable := slices.ContainsFunc(columns, func(c compiledColumn) bool { return c.editable })
	if !hasEditable {
		return nil
	}
	hidden, locked := evaluateStoredFieldConditions(record, form.fields)
	var out []string
	for _, col := range columns {
		if !col.editable || col.relation != nil || col.url != nil {
			continue
		}
		var field *compiledField
		for i := range form.fields {
			if form.fields[i].name == col.name {
				field = &form.fields[i]
				break
			}
		}
		if field == nil || field.disabled || hidden[field.name] || locked[field.name] {
			continue
		}
		out = append(out, col.name)
	}
	return out
}

func evaluateStoredFieldConditions[M any](record *M, fields []compiledField) (hidden, locked map[string]bool) {
	hasCond := slices.ContainsFunc(fields, func(f compiledField) bool {
		return f.visibleWhen != nil || f.disabledWhen != nil
	})
	if !hasCond {
		return nil, nil
	}
	state := heldFormState(record, fields)
	for _, f := range fields {
		if _, ok := state[f.name]; !ok {
			state[f.name] = jsontext.Value("null")
		}
	}
	hidden = evalVisibility(fields, state)
	locked = make(map[string]bool)
	for _, f := range fields {
		if !hidden[f.name] && f.disabledWhen != nil && evaluateCondition(f.disabledWhen, state) {
			locked[f.name] = true
		}
	}
	return hidden, locked
}

// updateCell answers PATCH {path}/_records/{resource}/{key}/_cell under strict security ordering:
// 401 -> 403 panel -> 404 resource -> 403 CanViewAny -> 404 live Query(user) (out-of-scope or trashed)
// -> 403 CanUpdate BEFORE reading or validating JSON (403 beats 400 and 422) -> 400/422 payload,
// condition, and single-field validation -> transaction + live inScope rollback -> 200 Saved.
func (c *compiledResource[M, U]) updateCell(r *web.Request, p *Panel[U], user *U, rawKey string) *web.Response {
	if ok, err := c.canViewAny(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	parsedKey, ok := parseKey(c.m.model.Key.Type, rawKey)
	if !ok {
		return web.Fail(errNotFound)
	}

	var savedKey string
	err := db.Transaction(r, func(ctx context.Context) error {
		q := c.query(ctx, user, scopeLive)
		if c.m.conflictCheck {
			q = q.LockForUpdate()
		}
		found, err := q.Find(ctx, parsedKey)
		if db.IsNotFound(err) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		record := &found
		if ok, err := allowed(ctx, user, c.def.CanUpdate(record)); err != nil || !ok || c.def.Update == nil || c.m.form == nil {
			return forbiddenOr(err)
		}

		var rawBytes []byte
		if r.Request != nil && r.Request.Body != nil {
			rawBytes, err = io.ReadAll(io.LimitReader(r.Request.Body, maxPageFormBodyBytes+1))
			if err != nil {
				return err
			}
			if len(rawBytes) > maxPageFormBodyBytes {
				return &web.Error{Status: http.StatusRequestEntityTooLarge, Message: "Payload too large."}
			}
			r.Request.Body = io.NopCloser(bytes.NewReader(rawBytes))
		}
		if len(bytes.TrimSpace(rawBytes)) == 0 {
			return &web.Error{Status: http.StatusBadRequest, Message: "Invalid JSON payload."}
		}
		var rawObj map[string]jsontext.Value
		if err := json.Unmarshal(rawBytes, &rawObj); err != nil || rawObj == nil {
			return &web.Error{Status: http.StatusBadRequest, Message: "Invalid JSON payload."}
		}

		locale := p.locale
		for k := range rawObj {
			if k != "column" && k != "value" && k != "expected_version" {
				return cellSingleFieldError("column", textCellRequestInvalid.in(locale))
			}
		}

		rawColVal, hasCol := rawObj["column"]
		if !hasCol || rawColVal.Kind() != '"' {
			return cellSingleFieldError("column", textCellColumnNotEditable.in(locale))
		}
		var requestedCol string
		if err := json.Unmarshal(rawColVal, &requestedCol); err != nil {
			return cellSingleFieldError("column", textCellColumnNotEditable.in(locale))
		}

		var colSpec *compiledColumn
		for i := range c.m.table.columns {
			cc := &c.m.table.columns[i]
			if cc.editable && cc.relation == nil && cc.url == nil && cc.name == requestedCol {
				colSpec = cc
				break
			}
		}
		if colSpec == nil {
			return cellSingleFieldError("column", textCellColumnNotEditable.in(locale))
		}
		// Always take the field name from the server's column declaration, never the client string.
		colName := colSpec.source.Name
		editableSpec := columnEditableSpec(colSpec.node)
		if editableSpec == nil {
			return cellSingleFieldError("column", textCellColumnNotEditable.in(locale))
		}

		var field *compiledField
		for i := range c.m.form.fields {
			if c.m.form.fields[i].name == colName {
				field = &c.m.form.fields[i]
				break
			}
		}
		if field == nil {
			return cellSingleFieldError("column", textCellColumnNotEditable.in(locale))
		}
		if field.disabled || field.relation != nil || field.manyToMany != "" || field.joinIndex != nil {
			return cellSingleFieldError(colName, textCellFieldLocked.in(locale))
		}

		expected, hasExpected, err := extractExpectedVersion(locale, rawObj, "expected_version")
		if err != nil {
			return err
		}
		if c.m.conflictCheck && hasExpected {
			currentVersion, err := c.computeRecordVersion(ctx, p.id, record)
			if err != nil {
				return err
			}
			if !versionsMatch(expected, currentVersion) {
				conflictErr, err := c.buildCellConflictError(ctx, p, record, colSpec, currentVersion)
				if err != nil {
					return err
				}
				return &conflictAbortError{err: conflictErr}
			}
		}

		rawValue, hasValue := rawObj["value"]
		if !hasValue || len(rawValue) == 0 || rawValue.Kind() == '[' || rawValue.Kind() == '{' {
			return cellSingleFieldError(colName, textCellRequestInvalid.in(locale))
		}

		hidden, locked := evaluateStoredFieldConditions(record, c.m.form.fields)
		if hidden[colName] || locked[colName] {
			return cellSingleFieldError(colName, textCellFieldLocked.in(locale))
		}

		normalized, err := validateCellScalar(locale, colName, field.label, field.vnFormat, field.phoneE164, editableSpec, rawValue)
		if err != nil {
			return err
		}

		singleBody := map[string]jsontext.Value{colName: normalized}
		nr, err := rewriteJSONRequest(r.WithContext(ctx), singleBody)
		if err != nil {
			return err
		}
		input := c.def.Update.newInput()
		if err := nr.ValidateInto(input); err != nil {
			return err
		}

		// Single-column update inside the same transaction: never runs saveJoins or upload sync, and rolls
		// back with 403 if the updated record leaves live Query(user).
		if err := c.def.Update.update(ctx, user, record, input); err != nil {
			return err
		}
		if record == nil {
			return errForbidden
		}
		key := keyText(reflect.ValueOf(record).Elem().FieldByIndex(c.m.model.Key.Index))
		if _, err := c.findIn(ctx, user, key, scopeLive); err != nil {
			if err == errNotFound {
				return errForbidden
			}
			return err
		}
		savedKey = key
		return nil
	})
	return respondOrFail(err, schema.Saved{Key: savedKey})
}

func cellSingleFieldError(field, message string) error {
	return &web.InputError{
		Fields: validation.Errors{
			{Field: field, Messages: []string{message}},
		},
	}
}

func cellRequiredError(locale Locale, colName, label string) error {
	en := fmt.Sprintf("The %s field is required.", colName)
	return cellSingleFieldError(colName, validationMessage(locale, label, en))
}

func validateCellScalar(
	locale Locale,
	colName string,
	label string,
	vnFormat schema.VNTextFormat,
	phoneE164 bool,
	spec *schema.EditableCellSpec,
	raw jsontext.Value,
) (jsontext.Value, error) {
	switch spec.Kind {
	case schema.EditableCellText:
		switch raw.Kind() {
		case 'n':
			if spec.Required {
				return nil, cellRequiredError(locale, colName, label)
			}
			return jsontext.Value("null"), nil
		case '"':
			var s string
			if err := json.Unmarshal(raw, &s); err != nil {
				return nil, cellSingleFieldError(colName, textRepeaterExpectedString.in(locale))
			}
			trimmed := strings.TrimSpace(s)
			if trimmed == "" {
				if spec.Required {
					return nil, cellRequiredError(locale, colName, label)
				}
				return jsontext.Value("null"), nil
			}
			effective := trimmed
			if vnFormat != "" {
				norm, err := normalizeVNText(vnFormat, phoneE164, trimmed)
				if err != nil {
					return nil, cellSingleFieldError(colName, vnErrorMessage(locale, vnFormat, label))
				}
				effective = norm
			}
			if spec.MaxLength > 0 && utf8.RuneCountInString(effective) > spec.MaxLength {
				return nil, cellSingleFieldError(colName, repeaterMaxLength(locale, spec.MaxLength))
			}
			b, err := json.Marshal(effective)
			if err != nil {
				return nil, err
			}
			return jsontext.Value(b), nil
		default:
			return nil, cellSingleFieldError(colName, textRepeaterExpectedString.in(locale))
		}

	case schema.EditableCellToggle:
		if kind := raw.Kind(); kind != 't' && kind != 'f' {
			return nil, cellSingleFieldError(colName, textRepeaterExpectedBool.in(locale))
		}
		return raw, nil

	case schema.EditableCellSelect:
		switch raw.Kind() {
		case 'n':
			if spec.Required {
				return nil, cellRequiredError(locale, colName, label)
			}
			return jsontext.Value("null"), nil
		case '"':
			var s string
			if err := json.Unmarshal(raw, &s); err != nil {
				return nil, cellSingleFieldError(colName, textChoiceNotAllowed.in(locale))
			}
			if s == "" {
				if spec.Required {
					return nil, cellRequiredError(locale, colName, label)
				}
				return jsontext.Value("null"), nil
			}
			allowedChoice := slices.ContainsFunc(spec.Options, func(opt schema.Choice) bool {
				return opt.Value == s
			})
			if !allowedChoice {
				return nil, cellSingleFieldError(colName, textChoiceNotAllowed.in(locale))
			}
			b, err := json.Marshal(s)
			if err != nil {
				return nil, err
			}
			return jsontext.Value(b), nil
		default:
			return nil, cellSingleFieldError(colName, textChoiceNotAllowed.in(locale))
		}

	case schema.EditableCellMoney:
		switch raw.Kind() {
		case 'n':
			if spec.Required {
				return nil, cellRequiredError(locale, colName, label)
			}
			return jsontext.Value("null"), nil
		case '"':
			var s string
			if err := json.Unmarshal(raw, &s); err == nil && strings.TrimSpace(s) == "" {
				if spec.Required {
					return nil, cellRequiredError(locale, colName, label)
				}
				return jsontext.Value("null"), nil
			}
			return nil, cellSingleFieldError(colName, textRepeaterExpectedInteger.in(locale))
		case '0':
			val, ok := parseExactInt64JSON(string(raw))
			if !ok || val < -maxSafeMoney || val > maxSafeMoney {
				return nil, cellSingleFieldError(colName, textRepeaterExpectedInteger.in(locale))
			}
			if err := checkCellNumericBounds(locale, colName, float64(val), spec, true); err != nil {
				return nil, err
			}
			return jsontext.Value(strconv.FormatInt(val, 10)), nil
		default:
			return nil, cellSingleFieldError(colName, textRepeaterExpectedInteger.in(locale))
		}

	case schema.EditableCellNumber:
		switch raw.Kind() {
		case 'n':
			if spec.Required {
				return nil, cellRequiredError(locale, colName, label)
			}
			return jsontext.Value("null"), nil
		case '"':
			var s string
			if err := json.Unmarshal(raw, &s); err == nil && strings.TrimSpace(s) == "" {
				if spec.Required {
					return nil, cellRequiredError(locale, colName, label)
				}
				return jsontext.Value("null"), nil
			}
			return nil, cellSingleFieldError(colName, textRepeaterExpectedNumber.in(locale))
		case '0':
			val, err := strconv.ParseFloat(string(raw), 64)
			if err != nil || math.IsNaN(val) || math.IsInf(val, 0) {
				return nil, cellSingleFieldError(colName, textRepeaterExpectedNumber.in(locale))
			}
			if err := checkCellNumericBounds(locale, colName, val, spec, false); err != nil {
				return nil, err
			}
			return raw, nil
		default:
			return nil, cellSingleFieldError(colName, textRepeaterExpectedNumber.in(locale))
		}
	}
	return nil, cellSingleFieldError(colName, textCellColumnNotEditable.in(locale))
}

func parseExactInt64JSON(raw string) (int64, bool) {
	if strings.ContainsAny(raw, ".eE") {
		return 0, false
	}
	v, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		return 0, false
	}
	return v, true
}

func checkCellNumericBounds(locale Locale, colName string, val float64, spec *schema.EditableCellSpec, isMoney bool) error {
	if spec.Min != nil && val < *spec.Min {
		if isMoney || math.Trunc(*spec.Min) == *spec.Min {
			return cellSingleFieldError(colName, repeaterIntMin(locale, int64(*spec.Min)))
		}
		return cellSingleFieldError(colName, repeaterNumberMin(locale, *spec.Min))
	}
	if spec.Max != nil && val > *spec.Max {
		if isMoney || math.Trunc(*spec.Max) == *spec.Max {
			return cellSingleFieldError(colName, repeaterIntMax(locale, int64(*spec.Max)))
		}
		return cellSingleFieldError(colName, repeaterNumberMax(locale, *spec.Max))
	}
	return nil
}
