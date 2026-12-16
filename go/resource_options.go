package tinoleaf

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"maps"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	laravel "go.laravel.com"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/fold"
	"github.com/tinovn/tinoleaf/go/schema"
)

const (
	// maxChoices is the most choices GET _options returns.
	maxChoices = 50
	// maxServerChoices is the most choices POST _options returns.
	maxServerChoices = 200
	// maxRecordKeyChars matches $defs/Key maxLength in schema/v1/tinoleaf.schema.json.
	maxRecordKeyChars = 255
)

// errOptionsCallback signals that an OptionsUsing callback returned an error during save re-validation.
// The cause has already been reported via laravel.Report; callers turn it into a generic 500 JSON error.
var errOptionsCallback = errors.New("tinoleaf: options callback failed")

func failOrOptionsError(err error) *web.Response {
	if errors.Is(err, errOptionsCallback) {
		return web.JSON(schema.Error{Message: "Could not load options."}).WithStatus(500)
	}
	return web.Fail(err)
}

// options answers GET {path}/_options/{resource}/{name}?q=&record=&action=: the choices of a relationship
// select of the form (CanCreate; with record, CanUpdate of that record), of a relationship select filter
// of the table (CanViewAny) or of a custom action's dialog (CanRun, on record for a single-record action),
// read through the target resource's CanViewAny and Query(user), sorted by title.
func (c *compiledResource[M, U]) options(r *web.Request, p *Panel[U], user *U, name string) *web.Response {
	query := r.URL.Query()
	var rel *compiledRelation
	var err error
	if query.Has("action") {
		rel, err = c.actionRelationFor(r, user, name, query.Get("action"), query.Get("record"))
	} else {
		rel, err = c.relationFor(r, user, name, query.Get("record"), query.Has("record"))
	}
	if err != nil {
		return web.Fail(err)
	}
	target := p.resourceOf(rel.target.Type)
	if target == nil {
		return web.Fail(errNotFound)
	}
	if ok, err := target.canViewAny(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	q := r.URL.Query().Get("q")
	if utf8.RuneCountInString(q) > maxQueryChars {
		return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "q", Messages: []string{textSearchTooLong.in(p.locale)}}}})
	}
	choices, err := target.choices(r, user, rel.title, q)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(schema.Options{Data: choices})
}

// relationFor is the relationship behind name, once the user may use it: a form field (CanCreate, or
// CanUpdate of the record being edited) or a table filter (CanViewAny).
func (c *compiledResource[M, U]) relationFor(ctx context.Context, user *U, name, record string, editing bool) (*compiledRelation, error) {
	var field, filter *compiledRelation
	if c.m.form != nil {
		for _, f := range c.m.form.fields {
			if f.name == name {
				field = f.relation
			}
		}
	}
	if editing {
		if field == nil {
			return nil, errNotFound
		}
		found, err := c.find(ctx, user, record)
		if err != nil {
			return nil, err
		}
		if ok, err := allowed(ctx, user, c.def.CanUpdate(found)); err != nil || !ok {
			return nil, forbiddenOr(err)
		}
		return field, nil
	}
	for _, f := range c.m.table.filters {
		if f.name == name {
			filter = f.relation
		}
	}
	if field == nil && filter == nil {
		return nil, errNotFound
	}
	if field != nil {
		if ok, err := c.canCreate(ctx, user); err != nil {
			return nil, err
		} else if ok {
			return field, nil
		}
	}
	if filter != nil {
		if ok, err := c.canViewAny(ctx, user); err != nil {
			return nil, err
		} else if ok {
			return filter, nil
		}
	}
	return nil, errForbidden
}

// actionRelationFor is the relationship behind field name of custom action action's dialog, once the user
// may run it: CanViewAny, then CanRun (on the record, through Query(user), for a single-record action).
func (c *compiledResource[M, U]) actionRelationFor(ctx context.Context, user *U, name, action, record string) (*compiledRelation, error) {
	recordAction, bulk, header := c.findRecordAction(action), c.findBulkAction(action), c.findListHeaderAction(action)
	if recordAction == nil && bulk == nil && header == nil {
		return nil, errNotFound
	}
	if ok, err := c.canViewAny(ctx, user); err != nil || !ok {
		return nil, forbiddenOr(err)
	}
	var fields []compiledField
	switch {
	case recordAction != nil:
		if record == "" {
			return nil, errNotFound
		}
		// Custom actions take only records outside the trash, as _action does.
		found, err := c.findIn(ctx, user, record, scopeLive)
		if err != nil {
			return nil, err
		}
		if ok, err := c.canRunRecordAction(ctx, user, recordAction, found); err != nil || !ok {
			return nil, forbiddenOr(err)
		}
		fields = recordAction.fields
	case bulk != nil:
		fields = bulk.fields
	default:
		if ok, err := c.canRunHeaderAction(ctx, user, header); err != nil || !ok {
			return nil, forbiddenOr(err)
		}
		fields = header.fields
	}
	for _, f := range fields {
		if f.name == name && f.relation != nil {
			return f.relation, nil
		}
	}
	return nil, errNotFound
}

// choices are the first records of Query(user) whose title contains q, sorted by title.
func (c *compiledResource[M, U]) choices(r *web.Request, user *U, title column, q string) ([]schema.Choice, error) {
	builder, err := search(r, c.query(r, user, scopeLive), c.m.model.Table, []string{title.Name}, q)
	if err != nil {
		return nil, err
	}
	records, err := builder.OrderBy(c.m.model.Table + "." + title.Name).Limit(maxChoices).Get(r)
	if err != nil {
		return nil, err
	}
	out := make([]schema.Choice, len(records))
	for i := range records {
		v := reflect.ValueOf(&records[i]).Elem()
		label := cell(v.FieldByIndex(title.Index))
		text := ""
		if !label.IsNull() {
			text = scalarText(label)
		}
		out[i] = schema.Choice{Value: keyText(v.FieldByIndex(c.m.model.Key.Index)), Label: text}
	}
	return out, nil
}

// optionsPost answers POST {path}/_options/{resource}/{field_path}: choices computed on the server by
// OptionsUsing. Access is checked first via c.optionsFieldFor (never trusting record before authorization),
// then OptionsRequest shape is validated, the callback runs with of.record, results are filtered by q using
// Vietnamese accent-insensitive folding on Label, and capped at 200.
func (c *compiledResource[M, U]) optionsPost(r *web.Request, p *Panel[U], user *U, fieldPath string) *web.Response {
	rawBody, err := r.JSON[map[string]jsontext.Value]()
	if err != nil {
		if web.StatusOf(err) == 400 {
			return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "form", Messages: []string{textOptionsFormRequired.in(p.locale)}}}})
		}
		return web.Fail(err)
	}
	if rawBody == nil {
		return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "form", Messages: []string{textOptionsFormRequired.in(p.locale)}}}})
	}

	var recordStr, actionStr string
	if rawRec, ok := rawBody["record"]; ok {
		if rawRec.Kind() != '"' {
			return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "record", Messages: []string{textOptionsKeyInvalid.in(p.locale)}}}})
		}
		if err := json.Unmarshal(rawRec, &recordStr); err != nil {
			return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "record", Messages: []string{textOptionsKeyInvalid.in(p.locale)}}}})
		}
		if n := utf8.RuneCountInString(recordStr); n < 1 || n > maxRecordKeyChars {
			return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "record", Messages: []string{textOptionsKeyInvalid.in(p.locale)}}}})
		}
	}
	if rawAct, ok := rawBody["action"]; ok {
		if rawAct.Kind() != '"' {
			return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "action", Messages: []string{textOptionsKeyInvalid.in(p.locale)}}}})
		}
		if err := json.Unmarshal(rawAct, &actionStr); err != nil {
			return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "action", Messages: []string{textOptionsKeyInvalid.in(p.locale)}}}})
		}
		if actionStr == "" {
			return web.Fail(errNotFound)
		}
	}

	of, err := c.optionsFieldFor(r, user, fieldPath, recordStr, actionStr)
	if err != nil {
		return web.Fail(err)
	}
	if of.field.optionsUsing == nil {
		return web.Fail(errNotFound)
	}

	formMap, itemMap, itemIndex, q, invalid := parseOptionsRequestBody(p.locale, rawBody)
	if len(invalid) > 0 {
		return web.Fail(&web.InputError{Fields: invalid})
	}

	choices, err := of.field.optionsUsing.call(r, user, p.locale, of.record, formMap, itemMap, itemIndex, q)
	if err != nil {
		laravel.Report(r, fmt.Errorf("Tinoleaf options `%s.%s`: %w", c.m.slug, fieldPath, err))
		return web.JSON(schema.Error{Message: "Could not load options."}).WithStatus(500)
	}

	needle := fold.Fold(strings.TrimSpace(q))
	out := make([]schema.Choice, 0, min(len(choices), maxServerChoices))
	for _, ch := range choices {
		if needle != "" && !strings.Contains(fold.Fold(ch.Label), needle) {
			continue
		}
		out = append(out, ch)
		if len(out) >= maxServerChoices {
			break
		}
	}
	return web.JSON(schema.Options{Data: out})
}

func parseOptionsRequestBody(locale Locale, rawBody map[string]jsontext.Value) (
	formMap map[string]jsontext.Value,
	itemMap map[string]jsontext.Value,
	itemIndex []int,
	q string,
	invalid validation.Errors,
) {
	keys := slices.Sorted(maps.Keys(rawBody))
	for _, k := range keys {
		switch k {
		case "record", "action", "form", "item", "item_index", "q":
		default:
			invalid.Add(k, textOptionsUnknownField.in(locale))
		}
	}

	rawForm, hasForm := rawBody["form"]
	if !hasForm || rawForm.Kind() != '{' {
		invalid.Add("form", textOptionsFormRequired.in(locale))
	} else if err := json.Unmarshal(rawForm, &formMap); err != nil || formMap == nil {
		invalid.Add("form", textOptionsFormRequired.in(locale))
	}

	if rawItem, hasItem := rawBody["item"]; hasItem {
		if rawItem.Kind() != '{' {
			invalid.Add("item", textOptionsItemInvalid.in(locale))
		} else if err := json.Unmarshal(rawItem, &itemMap); err != nil || itemMap == nil {
			invalid.Add("item", textOptionsItemInvalid.in(locale))
		}
	}

	if rawIdx, hasIdx := rawBody["item_index"]; hasIdx {
		var parsed []int
		if rawIdx.Kind() != '[' {
			invalid.Add("item_index", textOptionsItemIndexInvalid.in(locale))
		} else {
			var elems []jsontext.Value
			if err := json.Unmarshal(rawIdx, &elems); err != nil || len(elems) < 1 || len(elems) > 2 {
				invalid.Add("item_index", textOptionsItemIndexInvalid.in(locale))
			} else {
				ok := true
				parsed = make([]int, 0, len(elems))
				for _, el := range elems {
					if el.Kind() != '0' {
						ok = false
						break
					}
					n, err := strconv.ParseInt(string(el), 10, 0)
					if err != nil || n < 0 {
						ok = false
						break
					}
					parsed = append(parsed, int(n))
				}
				if !ok {
					invalid.Add("item_index", textOptionsItemIndexInvalid.in(locale))
				} else {
					itemIndex = parsed
				}
			}
		}
	}

	if rawQ, hasQ := rawBody["q"]; hasQ {
		if rawQ.Kind() != '"' {
			invalid.Add("q", textRepeaterExpectedString.in(locale))
		} else if err := json.Unmarshal(rawQ, &q); err != nil {
			invalid.Add("q", textRepeaterExpectedString.in(locale))
		} else if utf8.RuneCountInString(q) > maxQueryChars {
			invalid.Add("q", textSearchTooLong.in(locale))
		}
	}

	return formMap, itemMap, itemIndex, q, invalid
}

func fieldsHaveOptionsUsing(fields []compiledField) bool {
	for _, f := range fields {
		if f.optionsUsing != nil {
			return true
		}
		if f.repeater != nil && fieldsHaveOptionsUsing(f.repeater.fields) {
			return true
		}
	}
	return false
}

// checkFieldOptions re-validates every visible, unlocked OptionsUsing field (top-level and inside Repeaters
// up to 2 levels) that carries a non-empty submitted value. Choices are checked in full (not capped at 200);
// empty values are skipped so required/min_items decides; callback errors are logged and return errOptionsCallback.
func (p *Panel[U]) checkFieldOptions(
	ctx context.Context,
	user *U,
	resourceSlug string,
	fields []compiledField,
	recordKey string,
	body map[string]jsontext.Value,
	heldState map[string]jsontext.Value,
	isUpdate bool,
	prep preparedFields,
	errorPrefix string,
) error {
	if !fieldsHaveOptionsUsing(fields) {
		return nil
	}
	formState := make(map[string]jsontext.Value, len(fields))
	if isUpdate && heldState != nil {
		maps.Copy(formState, heldState)
	}
	fieldByName := make(map[string]compiledField, len(fields))
	for _, f := range fields {
		fieldByName[f.name] = f
	}
	for k, v := range body {
		if f, ok := fieldByName[k]; ok && !f.jsonField && f.repeater == nil {
			formState[k] = submittedStateValue(f, v)
		} else {
			formState[k] = v
		}
	}
	for name := range prep.hidden {
		formState[name] = jsontext.Value("null")
	}

	var invalid validation.Errors
	var walk func(scopeFields []compiledField, values map[string]jsontext.Value, item map[string]jsontext.Value, itemIndex []int, pathPrefix string) error
	walk = func(scopeFields []compiledField, values map[string]jsontext.Value, item map[string]jsontext.Value, itemIndex []int, pathPrefix string) error {
		for _, f := range scopeFields {
			fieldPath := f.name
			if pathPrefix != "" {
				fieldPath = pathPrefix + "." + f.name
			}
			if prep.skipped[fieldPath] {
				continue
			}
			raw, ok := values[f.name]
			if !ok || len(raw) == 0 || raw.Kind() == 'n' {
				continue
			}
			if f.repeater != nil {
				if !fieldsHaveOptionsUsing(f.repeater.fields) || raw.Kind() != '[' {
					continue
				}
				var elems []map[string]jsontext.Value
				if err := json.Unmarshal(raw, &elems); err != nil {
					continue
				}
				for i, elem := range elems {
					if elem == nil {
						elem = map[string]jsontext.Value{}
					}
					nextIndex := append(slices.Clone(itemIndex), i)
					elemPath := fmt.Sprintf("%s.%d", fieldPath, i)
					if err := walk(f.repeater.fields, elem, elem, nextIndex, elemPath); err != nil {
						return err
					}
				}
				continue
			}
			if f.optionsUsing == nil {
				continue
			}
			_, isMulti := f.node.(schema.MultiSelectField)
			submitted, validShape := submittedOptionStrings(raw, isMulti, item == nil)
			if !validShape {
				invalid.Add(errorPrefix+fieldPath, textChoiceNotAllowed.in(p.locale))
				continue
			}
			if len(submitted) == 0 {
				continue
			}
			choices, err := f.optionsUsing.call(ctx, user, p.locale, recordKey, formState, item, itemIndex, "")
			if err != nil {
				laravel.Report(ctx, fmt.Errorf("Tinoleaf options `%s.%s`: %w", resourceSlug, fieldPath, err))
				return errOptionsCallback
			}
			allowed := make(map[string]bool, len(choices))
			for _, ch := range choices {
				allowed[ch.Value] = true
			}
			for _, val := range submitted {
				if !allowed[val] {
					invalid.Add(errorPrefix+fieldPath, textChoiceNotAllowed.in(p.locale))
					break
				}
			}
		}
		return nil
	}

	if err := walk(fields, body, nil, nil, ""); err != nil {
		return err
	}
	if len(invalid) > 0 {
		return &web.InputError{Fields: invalid}
	}
	return nil
}

func submittedOptionStrings(raw jsontext.Value, isMulti, trimTopLevel bool) ([]string, bool) {
	if isMulti {
		if raw.Kind() != '[' {
			return nil, false
		}
		var items []jsontext.Value
		if err := json.Unmarshal(raw, &items); err != nil {
			return nil, false
		}
		if len(items) == 0 {
			return nil, true
		}
		out := make([]string, 0, len(items))
		for _, el := range items {
			switch el.Kind() {
			case 'n':
				continue
			case '"':
				var s string
				if err := json.Unmarshal(el, &s); err != nil {
					return nil, false
				}
				if trimTopLevel {
					s = strings.TrimSpace(s)
				}
				out = append(out, s)
			case '0':
				out = append(out, rawKey(el))
			default:
				return nil, false
			}
		}
		return out, true
	}
	switch raw.Kind() {
	case '"':
		var s string
		if err := json.Unmarshal(raw, &s); err != nil {
			return nil, false
		}
		if strings.TrimSpace(s) == "" {
			return nil, true
		}
		if trimTopLevel {
			s = strings.TrimSpace(s)
		}
		return []string{s}, true
	case '0':
		return []string{rawKey(raw)}, true
	default:
		return nil, false
	}
}
