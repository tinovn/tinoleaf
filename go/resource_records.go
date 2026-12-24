package tinoleaf

import (
	"bytes"
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"io"
	"reflect"
	"slices"
	"strconv"
	"strings"

	"go.laravel.com/db"
	"go.laravel.com/middleware"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// record answers GET {path}/_records/{resource}/{key}: the form's fields of a record the user may view, a
// select as text, and the title of a relationship select in labels.
func (c *compiledResource[M, U]) record(r *web.Request, p *Panel[U], user *U, raw string) *web.Response {
	if c.m.form == nil {
		return web.Fail(errNotFound)
	}
	record, can, err := c.viewableRecord(r, user, raw)
	if err != nil {
		return web.Fail(err)
	}
	v := reflect.ValueOf(record).Elem()
	out := schema.Record{Key: keyText(v.FieldByIndex(c.m.model.Key.Index)), Data: map[string]schema.FieldValue{}, Can: can}
	for _, f := range c.m.form.fields {
		if f.joinIndex != nil {
			keys, labels, err := c.joinedTitles(r, p, user, record, f)
			if err != nil {
				return web.Fail(err)
			}
			out.Data[f.name] = schema.Strings(keys)
			if len(labels) > 0 {
				if out.MultiLabels == nil {
					out.MultiLabels = map[string]map[string]string{}
				}
				out.MultiLabels[f.name] = labels
			}
			continue
		}
		if f.jsonField {
			out.Data[f.name] = formatJSONFieldForRead(v.FieldByIndex(f.source.Index)).FieldValue()
			continue
		}
		if f.repeater != nil {
			out.Data[f.name] = readRepeaterFieldValue(v.FieldByIndex(f.source.Index))
			continue
		}
		fv := fieldValue(v.FieldByIndex(f.source.Index))
		if value, ok := fv.AsScalar(); ok {
			if _, isSelect := f.node.(schema.SelectField); isSelect && !value.IsNull() {
				value = schema.String(scalarText(value))
			}
			if f.relation != nil && !value.IsNull() {
				key := scalarText(value)
				titles, err := p.relatedTitles(r, user, f.relation, []string{key})
				if err != nil {
					return web.Fail(err)
				}
				if title, ok := titles[key]; ok && !title.IsNull() {
					if out.Labels == nil {
						out.Labels = map[string]string{}
					}
					out.Labels[f.name] = scalarText(title)
				}
			}
			fv = value.FieldValue()
		} else if keys, ok := fv.AsStrings(); ok && f.relation != nil && len(keys) > 0 {
			// A relationship multi_select on a list column: each chosen key's title, through the related resource.
			titles, err := p.relatedTitles(r, user, f.relation, keys)
			if err != nil {
				return web.Fail(err)
			}
			for key, title := range titles {
				if title.IsNull() {
					continue
				}
				if out.MultiLabels == nil {
					out.MultiLabels = map[string]map[string]string{}
				}
				if out.MultiLabels[f.name] == nil {
					out.MultiLabels[f.name] = map[string]string{}
				}
				out.MultiLabels[f.name][key] = scalarText(title)
			}
		}
		out.Data[f.name] = fv
	}
	out.Files = c.recordFiles(p.path, out.Key, record)
	if c.m.conflictCheck {
		ver, err := c.computeRecordVersion(r, p.id, record)
		if err != nil {
			return web.Fail(err)
		}
		out.Version = ver
	}
	return web.JSON(out)
}

// store answers POST {path}/_records/{resource}: CanCreate before the input is read, so a user without
// permission gets 403 and never 422; then the input, the relationship choices, and the write in a
// transaction that rolls back when the new record is outside Query(user).
func (c *compiledResource[M, U]) store(r *web.Request, p *Panel[U], user *U) *web.Response {
	if ok, err := c.canCreate(r, user); err != nil || !ok || c.def.Create == nil {
		return web.Fail(forbiddenOr(err))
	}
	var fields []compiledField
	if c.m.form != nil {
		fields = c.m.form.fields
	}
	prep, err := prepareWrite[M](r, p.locale, fields, nil)
	if err != nil {
		return web.Fail(err)
	}
	nr, body := prep.req, prep.body
	files, err := c.prepareFiles(nr, p, user, nil)
	if err != nil {
		return web.Fail(err)
	}
	input := c.def.Create.newInput()
	if err := mergeDeferredValidation(validateInputWithRepeaters(nr, input, fields, body, func(req *web.Request, dst any) error {
		return req.ValidateInto(dst)
	}), prep.fields); err != nil {
		return web.Fail(err)
	}
	if body == nil {
		body, err = nr.JSON[map[string]jsontext.Value]()
		if err != nil {
			return web.Fail(err)
		}
	}
	if err := p.checkFieldRelations(nr, user, fields, body); err != nil {
		return web.Fail(err)
	}
	if err := p.checkFieldOptions(nr, user, c.m.slug, fields, "", body, nil, false, prep.fields, ""); err != nil {
		return failOrOptionsError(err)
	}
	if err := files.copy(r); err != nil {
		files.finish(r, false)
		return web.Fail(err)
	}
	var key string
	err = db.Transaction(r, func(ctx context.Context) error {
		record, err := c.def.Create.create(ctx, user, input)
		if err != nil {
			return err
		}
		if err := c.saveJoins(ctx, p, user, record, body); err != nil {
			return err
		}
		key, err = c.inScope(ctx, user, record)
		return err
	})
	files.finish(r, err == nil)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(schema.Saved{Key: key}).WithStatus(201)
}

// update answers PATCH {path}/_records/{resource}/{key}: the record through Query(user), CanUpdate before
// the input, then as store. Fields the body leaves out keep their value (validation.Sometimes in the
// input type).
func (c *compiledResource[M, U]) update(r *web.Request, p *Panel[U], user *U, raw string) *web.Response {
	if c.m.conflictCheck {
		if ok, err := c.canViewAny(r, user); err != nil || !ok {
			return web.Fail(forbiddenOr(err))
		}
		parsedKey, ok := parseKey(c.m.model.Key.Type, raw)
		if !ok {
			return web.Fail(errNotFound)
		}
		var (
			key         string
			copiedFiles *fileChanges
		)
		err := db.Transaction(r, func(ctx context.Context) error {
			found, err := c.query(ctx, user, scopeAny).LockForUpdate().Find(ctx, parsedKey)
			if db.IsNotFound(err) {
				return errNotFound
			}
			if err != nil {
				return err
			}
			record := &found
			if ok, err := allowed(ctx, user, c.def.CanUpdate(record)); err != nil || !ok || c.def.Update == nil || c.trashed(record) {
				return forbiddenOr(err)
			}
			txReq := r.WithContext(ctx)
			rawBody, err := txReq.JSON[map[string]jsontext.Value]()
			if err != nil {
				return err
			}
			if rawBody == nil {
				rawBody = map[string]jsontext.Value{}
			}
			expected, hasExpected, err := extractExpectedVersion(p.locale, rawBody, "_expected_version")
			if err != nil {
				return err
			}
			if hasExpected {
				currentVersion, err := c.computeRecordVersion(ctx, p.id, record)
				if err != nil {
					return err
				}
				if !versionsMatch(expected, currentVersion) {
					conflictErr, err := c.buildFormConflictError(ctx, p, user, record, c.m.form, currentVersion, expected, rawBody)
					if err != nil {
						return err
					}
					return &conflictAbortError{err: conflictErr}
				}
				txReq, err = rewriteJSONRequest(txReq, rawBody)
				if err != nil {
					return err
				}
			}

			var fields []compiledField
			if c.m.form != nil {
				fields = c.m.form.fields
			}
			prep, err := prepareWrite(txReq, p.locale, fields, record)
			if err != nil {
				return err
			}
			nr, body := prep.req, prep.body
			files, err := c.prepareFiles(nr, p, user, record)
			if err != nil {
				return err
			}
			input := c.def.Update.newInput()
			if err := mergeDeferredValidation(validateInputWithRepeaters(nr, input, fields, body, func(req *web.Request, dst any) error {
				return req.ValidateInto(dst)
			}), prep.fields); err != nil {
				return err
			}
			if body == nil {
				body, err = nr.JSON[map[string]jsontext.Value]()
				if err != nil {
					return err
				}
			}
			if err := p.checkFieldRelations(nr, user, fields, body); err != nil {
				return err
			}
			if fieldsHaveOptionsUsing(fields) {
				heldState, err := c.heldFormStateWithJoins(nr, record, fields, prep.heldState, body)
				if err != nil {
					return err
				}
				recordKey := keyText(reflect.ValueOf(record).Elem().FieldByIndex(c.m.model.Key.Index))
				if err := p.checkFieldOptions(nr, user, c.m.slug, fields, recordKey, body, heldState, true, prep.fields, ""); err != nil {
					return err
				}
			}
			if err := files.copy(txReq); err != nil {
				files.finish(txReq, false)
				return err
			}
			copiedFiles = files
			if err := c.def.Update.update(ctx, user, record, input); err != nil {
				return err
			}
			if err := c.saveJoins(ctx, p, user, record, body); err != nil {
				return err
			}
			key, err = c.inScope(ctx, user, record)
			return err
		})
		if copiedFiles != nil {
			copiedFiles.finish(r, err == nil)
		}
		return respondOrFail(err, schema.Saved{Key: key})
	}

	record, err := c.find(r, user, raw)
	if err != nil {
		return web.Fail(err)
	}
	if ok, err := allowed(r, user, c.def.CanUpdate(record)); err != nil || !ok || c.def.Update == nil || c.trashed(record) {
		return web.Fail(forbiddenOr(err))
	}
	var fields []compiledField
	if c.m.form != nil {
		fields = c.m.form.fields
	}
	prep, err := prepareWrite(r, p.locale, fields, record)
	if err != nil {
		return web.Fail(err)
	}
	nr, body := prep.req, prep.body
	files, err := c.prepareFiles(nr, p, user, record)
	if err != nil {
		return web.Fail(err)
	}
	input := c.def.Update.newInput()
	if err := mergeDeferredValidation(validateInputWithRepeaters(nr, input, fields, body, func(req *web.Request, dst any) error {
		return req.ValidateInto(dst)
	}), prep.fields); err != nil {
		return web.Fail(err)
	}
	if body == nil {
		body, err = nr.JSON[map[string]jsontext.Value]()
		if err != nil {
			return web.Fail(err)
		}
	}
	if err := p.checkFieldRelations(nr, user, fields, body); err != nil {
		return web.Fail(err)
	}
	if fieldsHaveOptionsUsing(fields) {
		heldState, err := c.heldFormStateWithJoins(nr, record, fields, prep.heldState, body)
		if err != nil {
			return web.Fail(err)
		}
		recordKey := keyText(reflect.ValueOf(record).Elem().FieldByIndex(c.m.model.Key.Index))
		if err := p.checkFieldOptions(nr, user, c.m.slug, fields, recordKey, body, heldState, true, prep.fields, ""); err != nil {
			return failOrOptionsError(err)
		}
	}
	if err := files.copy(r); err != nil {
		files.finish(r, false)
		return web.Fail(err)
	}
	var key string
	err = db.Transaction(r, func(ctx context.Context) error {
		if err := c.def.Update.update(ctx, user, record, input); err != nil {
			return err
		}
		if err := c.saveJoins(ctx, p, user, record, body); err != nil {
			return err
		}
		key, err = c.inScope(ctx, user, record)
		return err
	})
	files.finish(r, err == nil)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(schema.Saved{Key: key})
}

// joinedKeys are the keys of every record joined to record through the belongs_to_many relationship of a
// NewMultiSelectRelation field, whatever the user may see.
func (c *compiledResource[M, U]) joinedKeys(ctx context.Context, record *M, f compiledField) ([]string, error) {
	loaded := *record
	if err := model.Load(ctx, &loaded, f.manyToMany); err != nil {
		return nil, err
	}
	list := reflect.ValueOf(&loaded).Elem().FieldByIndex(f.joinIndex)
	keys := make([]string, 0, list.Len())
	for i := range list.Len() {
		item := reflect.Indirect(list.Index(i))
		keys = append(keys, keyText(item.FieldByIndex(f.relation.target.Key.Index)))
	}
	return keys, nil
}

// joinedTitles are the records joined to record that the user may list in the related resource, in join
// order, with their non-empty titles by key.
func (c *compiledResource[M, U]) joinedTitles(ctx context.Context, p *Panel[U], user *U, record *M, f compiledField) ([]string, map[string]string, error) {
	joined, err := c.joinedKeys(ctx, record, f)
	if err != nil {
		return nil, nil, err
	}
	titles, err := p.relatedTitles(ctx, user, f.relation, joined)
	if err != nil {
		return nil, nil, err
	}
	keys := []string{}
	labels := map[string]string{}
	for _, key := range joined {
		title, ok := titles[key]
		if !ok {
			continue
		}
		keys = append(keys, key)
		if text := scalarText(title); !title.IsNull() && text != "" {
			labels[key] = text
		}
	}
	return keys, labels, nil
}

// saveJoins saves the join tables of the NewMultiSelectRelation fields body sends, inside the write's
// transaction. Every key sent was checked to be a record the user may list (checkRelations); joined keys
// the user may see but body leaves out are detached; joined keys the user may not see stay.
func (c *compiledResource[M, U]) saveJoins(ctx context.Context, p *Panel[U], user *U, record *M, body map[string]jsontext.Value) error {
	for _, f := range c.m.form.fields {
		raw, ok := body[f.name]
		if f.joinIndex == nil || f.relation == nil || !ok {
			continue
		}
		var wanted []string
		switch raw.Kind() {
		case 'n':
		case '[':
			var items []jsontext.Value
			if err := json.Unmarshal(raw, &items); err != nil {
				return err
			}
			for _, item := range items {
				if item.Kind() != 'n' {
					wanted = append(wanted, rawKey(item))
				}
			}
		default:
			wanted = []string{rawKey(raw)}
		}
		joined, err := c.joinedKeys(ctx, record, f)
		if err != nil {
			return err
		}
		visible, err := p.relatedTitles(ctx, user, f.relation, joined)
		if err != nil {
			return err
		}
		keyType := f.relation.target.Key.Type
		var detach, attach []any
		for _, key := range joined {
			if _, seen := visible[key]; seen && !slices.Contains(wanted, key) {
				if k, ok := parseKey(keyType, key); ok {
					detach = append(detach, k)
				}
			}
		}
		for _, key := range slices.Compact(slices.Sorted(slices.Values(wanted))) {
			if !slices.Contains(joined, key) {
				if k, ok := parseKey(keyType, key); ok {
					attach = append(attach, k)
				}
			}
		}
		if len(detach) > 0 {
			if _, err := model.Detach(ctx, record, f.manyToMany, detach...); err != nil {
				return err
			}
		}
		if len(attach) > 0 {
			if err := model.Attach(ctx, record, f.manyToMany, attach...); err != nil {
				return err
			}
		}
	}
	return nil
}

// destroy answers DELETE {path}/_records/{resource}/{key}: the record through Query(user) outside the
// trash (404 for one in it), CanDelete, then into the trash with soft deletes, else the resource's Delete
// (model.Delete by default, so hooks and events run).
func (c *compiledResource[M, U]) destroy(r *web.Request, user *U, raw string) *web.Response {
	record, err := c.findIn(r, user, raw, scopeLive)
	if err != nil {
		return web.Fail(err)
	}
	if ok, err := allowed(r, user, c.def.CanDelete(record)); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	if err := c.remove(r, user, record); err != nil {
		return web.Fail(err)
	}
	return web.NoContent()
}

// delete deletes record for good; its files go once the transaction it runs in commits.
func (c *compiledResource[M, U]) delete(ctx context.Context, user *U, record *M) error {
	files := c.ownedFiles(ctx, record)
	var err error
	if c.def.Delete != nil {
		err = c.def.Delete(ctx, user, record)
	} else {
		err = model.Delete(ctx, record)
	}
	if err != nil || len(files) == 0 {
		return err
	}
	return db.AfterCommit(ctx, func(ctx context.Context) error {
		removeFiles(ctx, files)
		return nil
	})
}

// inScope is the key of a record just written, still inside Query(user): a write must not move a record
// out of the user's scope (an owner column changed, say). 403 rolls the write back.
func (c *compiledResource[M, U]) inScope(ctx context.Context, user *U, record *M) (string, error) {
	if record == nil {
		return "", errForbidden
	}
	key := keyText(reflect.ValueOf(record).Elem().FieldByIndex(c.m.model.Key.Index))
	if _, err := c.find(ctx, user, key); err != nil {
		if err == errNotFound {
			return "", errForbidden
		}
		return "", err
	}
	return key, nil
}

// preparedFields tracks exact unprefixed field paths skipped as hidden or locked during write preparation,
// plus top-level fields hidden by visible_when (which appear as null in merged form state).
type preparedFields struct {
	skipped  map[string]bool
	hidden   map[string]bool
	deferred validation.Errors
}

func mergeDeferredValidation(err error, prep preparedFields) error {
	if len(prep.deferred) == 0 {
		return err
	}
	if err == nil {
		return &web.InputError{Fields: prep.deferred}
	}
	var inErr *web.InputError
	if errors.As(err, &inErr) {
		merged := slices.Clone(inErr.Fields)
		for _, fe := range prep.deferred {
			if !slices.ContainsFunc(merged, func(existing validation.FieldError) bool {
				return existing.Field == fe.Field
			}) {
				merged = append(merged, fe)
			}
		}
		return &web.InputError{Fields: merged}
	}
	return err
}

// writePrep is the result of prepareWrite.
type writePrep struct {
	req       *web.Request
	body      map[string]jsontext.Value
	heldState map[string]jsontext.Value
	fields    preparedFields
}

func heldFormState[M any](held *M, fields []compiledField) map[string]jsontext.Value {
	heldState := make(map[string]jsontext.Value, len(fields))
	v := reflect.ValueOf(held).Elem()
	for _, f := range fields {
		if f.joinIndex != nil {
			continue
		}
		heldState[f.name] = heldFieldStateValue(v, f)
	}
	return heldState
}

func (c *compiledResource[M, U]) heldFormStateWithJoins(
	ctx context.Context,
	held *M,
	fields []compiledField,
	existing map[string]jsontext.Value,
	body map[string]jsontext.Value,
) (map[string]jsontext.Value, error) {
	state := existing
	if state == nil {
		state = heldFormState(held, fields)
	}
	for _, f := range fields {
		if f.joinIndex == nil {
			continue
		}
		if _, inBody := body[f.name]; inBody {
			continue
		}
		keys, err := c.joinedKeys(ctx, held, f)
		if err != nil {
			return nil, err
		}
		if b, err := json.Marshal(keys); err == nil {
			state[f.name] = jsontext.Value(b)
		}
	}
	return state, nil
}

// prepareWrite applies static disabled, visible_when, disabled_when, and JSONInput validation/compaction
// before ValidateInto runs (schema/v1/http-contract.md §4).
//
// When no field needs pre-processing, it returns writePrep{req: r} untouched.
func prepareWrite[M any](r *web.Request, locale Locale, fields []compiledField, held *M) (writePrep, error) {
	if !fieldsNeedPrepare(fields) {
		return writePrep{req: r}, nil
	}
	body, err := r.JSON[map[string]jsontext.Value]()
	if err != nil {
		return writePrep{}, err
	}
	if body == nil {
		body = map[string]jsontext.Value{}
	}
	var heldState map[string]jsontext.Value
	if held != nil {
		heldState = heldFormState(held, fields)
	}
	modified, prepFields, err := prepareFieldMap(locale, fields, body, heldState, held != nil, "")
	if err != nil {
		return writePrep{}, err
	}
	if !modified {
		return writePrep{req: r, body: body, heldState: heldState, fields: prepFields}, nil
	}
	nr, err := rewriteJSONRequest(r, body)
	if err != nil {
		return writePrep{}, err
	}
	return writePrep{req: nr, body: body, heldState: heldState, fields: prepFields}, nil
}

func fieldsNeedPrepare(fields []compiledField) bool {
	return slices.ContainsFunc(fields, func(f compiledField) bool {
		_, isRadio := f.node.(schema.RadioField)
		return isRadio || f.disabled || f.disabledWhen != nil || f.visibleWhen != nil || f.jsonField || f.repeater != nil || f.vnFormat != ""
	})
}

// prepareFieldMap enforces static disabled, visible_when (dependency order, hidden -> null),
// disabled_when, JSONInput validation/compaction, and Repeater normalization on body.
func prepareFieldMap(
	locale Locale,
	fields []compiledField,
	body map[string]jsontext.Value,
	heldState map[string]jsontext.Value,
	isUpdate bool,
	errorPrefix string,
) (bool, preparedFields, error) {
	modified := false
	skipped := make(map[string]bool)
	var hiddenTop map[string]bool

	// A statically disabled field is never written from the request: on update it keeps the stored
	// value; on create or action dialog it uses its declared default (or is left absent).
	for _, f := range fields {
		if !f.disabled {
			continue
		}
		skipped[f.name] = true
		if isUpdate {
			if _, exists := body[f.name]; exists {
				delete(body, f.name)
				modified = true
			}
		} else {
			if def, ok := fieldDefaultJSON(f.node); ok {
				body[f.name] = def
				modified = true
			} else if _, exists := body[f.name]; exists {
				delete(body, f.name)
				modified = true
			}
		}
	}

	hasCond := slices.ContainsFunc(fields, func(f compiledField) bool {
		return f.disabledWhen != nil || f.visibleWhen != nil
	})
	if hasCond {
		state := make(map[string]jsontext.Value, len(fields))
		if isUpdate && heldState != nil {
			for _, f := range fields {
				if v, ok := heldState[f.name]; ok {
					state[f.name] = v
				} else {
					state[f.name] = jsontext.Value("null")
				}
			}
		} else {
			for _, f := range fields {
				if def, ok := fieldDefaultJSON(f.node); ok {
					state[f.name] = def
				} else {
					state[f.name] = jsontext.Value("null")
				}
			}
		}
		for _, f := range fields {
			if f.disabled {
				continue
			}
			if raw, ok := body[f.name]; ok {
				state[f.name] = submittedStateValue(f, raw)
			}
		}
		// Evaluate visible_when first in dependency order; hidden fields become null in state.
		hidden := evalVisibility(fields, state)
		hiddenTop = hidden
		for _, f := range fields {
			isHidden := hidden[f.name]
			isLocked := !isHidden && f.disabledWhen != nil && evaluateCondition(f.disabledWhen, state)
			if !isHidden && !isLocked {
				continue
			}
			skipped[f.name] = true
			if isUpdate {
				if _, exists := body[f.name]; exists {
					delete(body, f.name)
					modified = true
				}
			} else {
				if def, ok := fieldDefaultJSON(f.node); ok {
					body[f.name] = def
					modified = true
				} else if _, exists := body[f.name]; exists {
					delete(body, f.name)
					modified = true
				}
			}
		}
	}

	var invalid validation.Errors
	var deferred validation.Errors
	if slices.ContainsFunc(fields, func(f compiledField) bool { _, ok := f.node.(schema.RadioField); return ok }) {
		for _, f := range fields {
			if _, ok := f.node.(schema.RadioField); !ok || skipped[f.name] {
				continue
			}
			raw, ok := body[f.name]
			if !ok || len(raw) == 0 || raw.Kind() == 'n' {
				continue
			}
			if raw.Kind() != '"' {
				deferred.Add(errorPrefix+f.name, textChoiceNotAllowed.in(locale))
				if len(f.choices) > 0 {
					body[f.name] = marshalJSONString(f.choices[0])
				} else {
					delete(body, f.name)
				}
				modified = true
				continue
			}
			var s string
			if err := json.Unmarshal(raw, &s); err != nil {
				deferred.Add(errorPrefix+f.name, textChoiceNotAllowed.in(locale))
				if len(f.choices) > 0 {
					body[f.name] = marshalJSONString(f.choices[0])
				} else {
					delete(body, f.name)
				}
				modified = true
				continue
			}
			if s != "" && !slices.Contains(f.choices, s) {
				deferred.Add(errorPrefix+f.name, textChoiceNotAllowed.in(locale))
			}
		}
	}
	if slices.ContainsFunc(fields, func(f compiledField) bool { return f.vnFormat != "" }) {
		for _, f := range fields {
			if f.vnFormat == "" || skipped[f.name] {
				continue
			}
			raw, ok := body[f.name]
			if !ok || len(raw) == 0 || raw.Kind() == 'n' {
				continue
			}
			if raw.Kind() != '"' {
				invalid.Add(errorPrefix+f.name, textRepeaterExpectedString.in(locale))
				continue
			}
			var s string
			if err := json.Unmarshal(raw, &s); err != nil {
				invalid.Add(errorPrefix+f.name, textRepeaterExpectedString.in(locale))
				continue
			}
			if strings.TrimSpace(s) == "" {
				body[f.name] = jsontext.Value("null")
				modified = true
				continue
			}
			norm, err := normalizeVNText(f.vnFormat, f.phoneE164, s)
			if err != nil {
				invalid.Add(errorPrefix+f.name, vnErrorMessage(locale, f.vnFormat, f.label))
				continue
			}
			body[f.name] = marshalJSONString(norm)
			modified = true
		}
	}
	if slices.ContainsFunc(fields, func(f compiledField) bool { return f.jsonField }) {
		for _, f := range fields {
			if !f.jsonField || skipped[f.name] {
				continue
			}
			raw, ok := body[f.name]
			if !ok {
				continue
			}
			normalized, msg := parseJSONInput(locale, raw)
			if msg != "" {
				invalid.Add(errorPrefix+f.name, msg)
				continue
			}
			body[f.name] = normalized
			modified = true
		}
	}

	if slices.ContainsFunc(fields, func(f compiledField) bool { return f.repeater != nil }) {
		for _, f := range fields {
			if f.repeater == nil || skipped[f.name] {
				continue
			}
			raw, ok := body[f.name]
			if !ok {
				if isUpdate {
					continue
				}
				minReq := f.required || (f.repeater.minItems != nil && *f.repeater.minItems > 0)
				if !minReq {
					continue
				}
				raw = jsontext.Value("null")
			}
			var heldRaw jsontext.Value
			if isUpdate && heldState != nil {
				heldRaw = heldState[f.name]
			}
			normalized, repErrs := normalizeRepeaterLevel(
				locale, f.repeater, f.required, raw, heldRaw, isUpdate, errorPrefix, f.name, skipped,
			)
			if len(repErrs) > 0 {
				if raw.Kind() == '[' {
					deferred = append(deferred, repErrs...)
				} else {
					invalid = append(invalid, repErrs...)
				}
				continue
			}
			body[f.name] = normalized
			modified = true
		}
	}

	if len(invalid) > 0 {
		return false, preparedFields{}, &web.InputError{Fields: invalid}
	}

	return modified, preparedFields{skipped: skipped, hidden: hiddenTop, deferred: deferred}, nil
}

func heldFieldStateValue(v reflect.Value, f compiledField) jsontext.Value {
	if f.jsonField {
		sc := formatJSONFieldForRead(v.FieldByIndex(f.source.Index))
		if b, err := json.Marshal(sc); err == nil {
			return jsontext.Value(b)
		}
		return jsontext.Value("null")
	}
	if f.repeater != nil {
		return readRepeaterFieldValue(v.FieldByIndex(f.source.Index)).Raw()
	}
	fv := fieldValue(v.FieldByIndex(f.source.Index))
	if sc, ok := fv.AsScalar(); ok && !sc.IsNull() {
		if isSelectOrRadio(f.node) {
			fv = schema.String(scalarText(sc)).FieldValue()
		}
	}
	if b, err := json.Marshal(fv); err == nil {
		return jsontext.Value(b)
	}
	return jsontext.Value("null")
}

func submittedStateValue(f compiledField, raw jsontext.Value) jsontext.Value {
	if len(raw) == 0 || raw.Kind() == 'n' {
		return jsontext.Value("null")
	}
	if isSelectOrRadio(f.node) && raw.Kind() == '0' {
		if b, err := json.Marshal(string(raw)); err == nil {
			return jsontext.Value(b)
		}
	}
	if !f.jsonField && raw.Kind() == '"' {
		var s string
		if err := json.Unmarshal(raw, &s); err == nil {
			trimmed := strings.TrimSpace(s)
			if trimmed == "" {
				return jsontext.Value("null")
			}
			if trimmed != s {
				if b, err := json.Marshal(trimmed); err == nil {
					return jsontext.Value(b)
				}
			}
		}
	}
	return raw
}

func isSelectOrRadio(node schema.Field) bool {
	switch node.(type) {
	case schema.SelectField, schema.RadioField:
		return true
	default:
		return false
	}
}

func rewriteJSONRequest(r *web.Request, body map[string]jsontext.Value) (*web.Request, error) {
	raw, err := json.Marshal(body)
	if err != nil {
		return nil, err
	}
	// Clone with r.Context() and re-attach r.Context() after web.NewRequest so the rewritten
	// request keeps go.laravel.com's application scope (DB/storage/auth) instead of the empty
	// kernelScope that web.NewRequest attaches by default.
	hr := r.Request.Clone(r.Context())
	hr.Body = io.NopCloser(bytes.NewReader(raw))
	hr.ContentLength = int64(len(raw))
	hr.Header.Set("Content-Type", "application/json")
	nr := web.NewRequest(hr).WithContext(r.Context())
	nr.SetRoute(r.Route())
	if r.HasSession() {
		nr.SetSession(r.Session())
	}
	nr.SetCookies(r.Cookies())
	nr.SetLimits(r.Limits())
	nop := func(*web.Request) *web.Response { return nil }
	middleware.TrimStrings{}.Handle(nr, nop)
	middleware.ConvertEmptyStrings{}.Handle(nr, nop)
	return nr, nil
}

// checkFieldRelations checks every key a relationship field sends (one for a select, each of a
// multi_select's list) against the related resource; one the user may not list is 422 on that field. A
// field the body leaves out or sends as null is not checked.
func (p *Panel[U]) checkFieldRelations(ctx context.Context, user *U, fields []compiledField, body map[string]jsontext.Value) error {
	var invalid validation.Errors
	for _, f := range fields {
		raw, ok := body[f.name]
		if f.relation == nil || !ok || raw.Kind() == 'n' {
			continue
		}
		var keys []string
		if raw.Kind() == '[' {
			var items []jsontext.Value
			if err := json.Unmarshal(raw, &items); err != nil {
				invalid.Add(f.name, textChoiceNotAllowed.in(p.locale))
				continue
			}
			for _, item := range items {
				if item.Kind() != 'n' {
					keys = append(keys, rawKey(item))
				}
			}
		} else {
			keys = []string{rawKey(raw)}
		}
		slices.Sort(keys)
		keys = slices.Compact(keys)
		if len(keys) == 0 {
			continue
		}
		titles, err := p.relatedTitles(ctx, user, f.relation, keys)
		if err != nil {
			return err
		}
		for _, key := range keys {
			if _, found := titles[key]; !found {
				invalid.Add(f.name, textChoiceNotAllowed.in(p.locale))
				break
			}
		}
	}
	if len(invalid) > 0 {
		return &web.InputError{Fields: invalid}
	}
	return nil
}

// rawKey is a JSON key as text: a string unquoted, a number as written.
func rawKey(raw jsontext.Value) string {
	key := string(raw)
	if raw.Kind() == '"' {
		if s, err := strconv.Unquote(key); err == nil {
			key = s
		}
	}
	return key
}

// bulkDelete answers POST {path}/_action/{resource}/bulk_delete (whether or not the table shows the action,
// as in the Rust version: CanDelete decides): CanViewAny; 1 to 100 keys (duplicates
// count once); one key malformed or outside Query(user) refuses the whole batch with 404; each record
// still needs CanDelete (the others are skipped and counted); one transaction.
func (c *compiledResource[M, U]) bulkDelete(r *web.Request, p *Panel[U], user *U) *web.Response {
	if ok, err := c.canViewAny(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	var in schema.BulkActionRequest
	if err := r.ValidateInto(&in); err != nil {
		return web.Fail(err)
	}
	var ids []string
	for _, id := range in.IDs {
		if !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	if len(ids) < 1 || len(ids) > 100 {
		return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "ids", Messages: []string{textIdsCount.in(p.locale)}}}})
	}
	deleted := 0
	err := db.Transaction(r, func(ctx context.Context) error {
		records := make([]*M, 0, len(ids))
		for _, id := range ids {
			record, err := c.findIn(ctx, user, id, scopeLive)
			if err != nil {
				return err
			}
			records = append(records, record)
		}
		for _, record := range records {
			ok, err := allowed(ctx, user, c.def.CanDelete(record))
			if err != nil {
				return err
			}
			if !ok {
				continue
			}
			if err := c.remove(ctx, user, record); err != nil {
				return err
			}
			deleted++
		}
		return nil
	})
	if err != nil {
		return web.Fail(err)
	}
	result := schema.ActionResult{Notification: schema.Notification{
		Status: schema.NotificationSuccess, Title: deletedTitle(p.locale, deleted, len(ids)),
	}}
	if c.m.softDelete != nil {
		result.Notification.Title = trashedTitle(p.locale, deleted, len(ids))
	}
	if deleted < len(ids) {
		result.Notification.Status = schema.NotificationWarning
		result.Notification.Body = deletedBody(p.locale, len(ids)-deleted)
	}
	return web.JSON(result)
}
