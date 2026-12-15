package tinoleaf

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"reflect"
	"slices"
	"strconv"

	"go.laravel.com/db"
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
	return web.JSON(out)
}

// store answers POST {path}/_records/{resource}: CanCreate before the input is read, so a user without
// permission gets 403 and never 422; then the input, the relationship choices, and the write in a
// transaction that rolls back when the new record is outside Query(user).
func (c *compiledResource[M, U]) store(r *web.Request, p *Panel[U], user *U) *web.Response {
	if ok, err := c.canCreate(r, user); err != nil || !ok || c.def.Create == nil {
		return web.Fail(forbiddenOr(err))
	}
	files, err := c.prepareFiles(r, p, user, nil)
	if err != nil {
		return web.Fail(err)
	}
	input := c.def.Create.newInput()
	if err := r.ValidateInto(input); err != nil {
		return web.Fail(err)
	}
	if err := c.checkRelations(r, p, user); err != nil {
		return web.Fail(err)
	}
	body, err := r.JSON[map[string]jsontext.Value]()
	if err != nil {
		return web.Fail(err)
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
	record, err := c.find(r, user, raw)
	if err != nil {
		return web.Fail(err)
	}
	if ok, err := allowed(r, user, c.def.CanUpdate(record)); err != nil || !ok || c.def.Update == nil {
		return web.Fail(forbiddenOr(err))
	}
	files, err := c.prepareFiles(r, p, user, record)
	if err != nil {
		return web.Fail(err)
	}
	input := c.def.Update.newInput()
	if err := r.ValidateInto(input); err != nil {
		return web.Fail(err)
	}
	if err := c.checkRelations(r, p, user); err != nil {
		return web.Fail(err)
	}
	body, err := r.JSON[map[string]jsontext.Value]()
	if err != nil {
		return web.Fail(err)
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

// checkRelations refuses a relationship field whose value is not a record the user may list in the
// related resource, the choices _options offers ("exists" rules check the whole table).
func (c *compiledResource[M, U]) checkRelations(r *web.Request, p *Panel[U], user *U) error {
	body, err := r.JSON[map[string]jsontext.Value]()
	if err != nil {
		return err
	}
	return p.checkFieldRelations(r, user, c.m.form.fields, body)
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
