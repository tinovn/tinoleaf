package tinoleaf

// _relations: the records related to one record through a relation manager declared on its resource
// (schema/v1/http-contract.md §4). Parent first, then child: the parent resource (404), its CanViewAny
// (403), the parent through its Query (404) and CanView (403), the relation and the kind the operation
// needs (404), CanViewAny of the child (403), and CanUpdate of the parent before any write or attach list
// (403 before 422). Every child query starts from the child's Query narrowed to the parent, so a child of
// another parent, or one out of the user's sight, is 404.

import (
	"context"
	"encoding/json/jsontext"
	"errors"
	"log/slog"
	"reflect"
	"slices"
	"strings"
	"unicode/utf8"

	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// relationOp is what one _relations request asks of a relation.
type relationOp struct {
	name      string // rows, create, update, delete, attach-options, attach, detach
	childKey  string // update, delete: the child's key
	parentKey string
	// belongs_to_many: the keys joined to the parent, and the writes on its join table.
	joined []string
	attach func(ctx context.Context, keys []any) error
	detach func(ctx context.Context, keys []any) error
}

// needs is the kind of relation the operation needs; rows are read from either.
func (op relationOp) needs() schema.RelationKind {
	switch op.name {
	case "create", "update", "delete", "reorder":
		return schema.RelationKindHasMany
	case "attach-options", "attach", "detach":
		return schema.RelationKindBelongsToMany
	}
	return ""
}

func (p *Panel[U]) relationOn(name string) func(r *web.Request) *web.Response {
	return func(r *web.Request) *web.Response {
		return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response {
			op := relationOp{name: name, childKey: r.PathValue("key")}
			return res.relation(r, p, user, r.PathValue("parent"), r.PathValue("relation"), op)
		})
	}
}

func (c *compiledResource[M, U]) relation(r *web.Request, p *Panel[U], user *U, key, name string, op relationOp) *web.Response {
	if ok, err := c.canViewAny(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	parent, err := c.find(r, user, key)
	if err != nil {
		return web.Fail(err)
	}
	if ok, err := allowed(r, user, c.def.CanView(parent)); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	i := slices.IndexFunc(c.m.relations, func(rel *compiledRelationManager) bool { return rel.name == name })
	if i < 0 {
		return web.Fail(errNotFound)
	}
	rel := c.m.relations[i]
	if kind := op.needs(); kind != "" && kind != rel.kind {
		return web.Fail(errNotFound)
	}
	child := p.findResource(rel.childSlug)
	if child == nil {
		return web.Fail(errNotFound)
	}
	if ok, err := child.canViewAny(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	if op.name != "rows" {
		if ok, err := allowed(r, user, c.def.CanUpdate(parent)); err != nil || !ok {
			return web.Fail(forbiddenOr(err))
		}
		if c.trashed(parent) {
			return web.Fail(&web.Error{Status: 409, Message: textParentTrashed.in(p.locale)})
		}
	}
	op.parentKey = keyText(reflect.ValueOf(parent).Elem().FieldByIndex(c.m.model.Key.Index))
	if rel.kind == schema.RelationKindBelongsToMany {
		loaded := *parent
		if err := model.Load(r, &loaded, rel.relationName); err != nil {
			return web.Fail(err)
		}
		list := reflect.ValueOf(&loaded).Elem().FieldByIndex(rel.joinIndex)
		for i := range list.Len() {
			op.joined = append(op.joined, keyText(reflect.Indirect(list.Index(i)).FieldByIndex(rel.target.Key.Index)))
		}
		op.attach = func(ctx context.Context, keys []any) error {
			return model.Attach(ctx, parent, rel.relationName, keys...)
		}
		op.detach = func(ctx context.Context, keys []any) error {
			_, err := model.Detach(ctx, parent, rel.relationName, keys...)
			return err
		}
	}
	return child.relationChild(r, p, user, rel, op)
}

func (c *compiledResource[M, U]) relationChild(r *web.Request, p *Panel[U], user *U, rel *compiledRelationManager, op relationOp) *web.Response {
	if rel.kind == schema.RelationKindBelongsToMany {
		var keys []any
		for _, key := range op.joined {
			if k, ok := parseKey(c.m.model.Key.Type, key); ok {
				keys = append(keys, k)
			}
		}
		// An empty list matches nothing.
		among := func(b *model.Builder[M]) *model.Builder[M] {
			return b.WhereIn(c.m.model.Table+"."+c.m.model.Key.Name, keys)
		}
		switch op.name {
		case "rows":
			return c.rowsIn(r, p, user, rel.table, among)
		case "attach-options":
			return c.attachOptions(r, p, user, rel, op.joined)
		case "attach":
			return c.attachChild(r, p, user, op)
		case "detach":
			return c.detachChild(r, p, user, op, among)
		}
		return web.Fail(errNotFound)
	}
	fk, ok := foreignKeyValue(rel.foreignKey, op.parentKey)
	if !ok {
		return web.Fail(errNotFound)
	}
	ofParent := func(b *model.Builder[M]) *model.Builder[M] {
		return b.Where(c.m.model.Table+"."+rel.foreignKey.Name, "=", fk)
	}
	switch op.name {
	case "rows":
		return c.rowsInRelation(r, p, user, rel.table, ofParent, rel.form != nil)
	case "create":
		return c.storeChild(r, p, user, rel, fk)
	case "update":
		return c.updateChild(r, p, user, rel, fk, op.childKey, ofParent)
	case "delete":
		record, err := c.findAmong(r, user, op.childKey, scopeLive, ofParent)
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
	case "reorder":
		return c.reorderChild(r, p, user, rel, ofParent)
	}
	return web.Fail(errNotFound)
}

// foreignKeyValue is the parent's key (text, as in schema v1) as a value of the child's foreign key.
func foreignKeyValue(fk *column, parentKey string) (any, bool) {
	t := fk.Type
	for t.Kind() == reflect.Pointer {
		t = t.Elem()
	}
	return parseKey(t, parentKey)
}

// findAmong is findIn among the records narrow keeps.
func (c *compiledResource[M, U]) findAmong(ctx context.Context, user *U, raw string, s scope, narrow func(*model.Builder[M]) *model.Builder[M]) (*M, error) {
	key, ok := parseKey(c.m.model.Key.Type, raw)
	if !ok {
		return nil, errNotFound
	}
	record, err := narrow(c.query(ctx, user, s)).Find(ctx, key)
	if db.IsNotFound(err) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	return &record, nil
}

// validateChild reads the child's input with the parent's key as its foreign key, whatever the body
// sends: an error on the foreign key is dropped (the body's value is never used), and the input's foreign
// key field gets the parent's key. The write sets the column again, for an input without that field.
func validateChild(r *web.Request, input any, fk *column, value any) error {
	err := r.ValidateInto(input)
	var invalid *web.InputError
	if errors.As(err, &invalid) {
		var kept validation.Errors
		for _, field := range invalid.Fields {
			if field.Field != fk.Name && !strings.HasPrefix(field.Field, fk.Name+".") {
				kept = append(kept, field)
			}
		}
		if len(kept) > 0 {
			return &web.InputError{Fields: kept, Bag: invalid.Bag}
		}
		err = nil
	}
	if err != nil {
		return err
	}
	setInputField(reflect.ValueOf(input).Elem(), fk.Name, reflect.ValueOf(value))
	return nil
}

// setInputField sets the field of input sent under name (its JSON name) to value: a plain field, a
// pointer, or a validation.Sometimes, which becomes present.
func setInputField(input reflect.Value, name string, value reflect.Value) {
	for _, sf := range reflect.VisibleFields(input.Type()) {
		tag, _, _ := strings.Cut(sf.Tag.Get("json"), ",")
		if !sf.IsExported() || (tag != name && (tag != "" || db.ColumnName(sf.Name) != name)) {
			continue
		}
		field := input.FieldByIndex(sf.Index)
		if field.Kind() == reflect.Struct {
			present, v := field.FieldByName("Present"), field.FieldByName("Value")
			if present.IsValid() && present.Kind() == reflect.Bool && v.IsValid() && setValue(v, value) {
				present.SetBool(true)
			}
			return
		}
		setValue(field, value)
		return
	}
}

func setValue(field, value reflect.Value) bool {
	switch {
	case value.Type().ConvertibleTo(field.Type()):
		field.Set(value.Convert(field.Type()))
	case field.Kind() == reflect.Pointer && value.Type().ConvertibleTo(field.Type().Elem()):
		ptr := reflect.New(field.Type().Elem())
		ptr.Elem().Set(value.Convert(field.Type().Elem()))
		field.Set(ptr)
	default:
		return false
	}
	return true
}

func (c *compiledResource[M, U]) storeChild(r *web.Request, p *Panel[U], user *U, rel *compiledRelationManager, fk any) *web.Response {
	if rel.form == nil {
		return web.Fail(errNotFound)
	}
	if ok, err := c.canCreate(r, user); err != nil || !ok || c.def.Create == nil {
		return web.Fail(forbiddenOr(err))
	}
	prep, err := prepareWrite[M](r, p.locale, rel.form.fields, nil)
	if err != nil {
		return web.Fail(err)
	}
	nr, body := prep.req, prep.body
	input := c.def.Create.newInput()
	if err := mergeDeferredValidation(validateInputWithRepeaters(nr, input, rel.form.fields, body, func(req *web.Request, dst any) error {
		return validateChild(req, dst, rel.foreignKey, fk)
	}), prep.fields); err != nil {
		return web.Fail(err)
	}
	if body == nil {
		body, err = nr.JSON[map[string]jsontext.Value]()
		if err != nil {
			return web.Fail(err)
		}
	}
	if err := p.checkFieldRelations(nr, user, rel.form.fields, body); err != nil {
		return web.Fail(err)
	}
	var key string
	err = db.Transaction(r, func(ctx context.Context) error {
		record, err := c.def.Create.create(ctx, user, input)
		if err != nil {
			return err
		}
		if record == nil {
			return errForbidden
		}
		if err := model.Update(ctx, record, db.Values{rel.foreignKey.Name: fk}); err != nil {
			return err
		}
		key, err = c.inScope(ctx, user, record)
		return err
	})
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(schema.Saved{Key: key}).WithStatus(201)
}

func (c *compiledResource[M, U]) updateChild(r *web.Request, p *Panel[U], user *U, rel *compiledRelationManager, fk any, raw string, ofParent func(*model.Builder[M]) *model.Builder[M]) *web.Response {
	if rel.form == nil {
		return web.Fail(errNotFound)
	}
	if c.m.conflictCheck {
		parsedKey, ok := parseKey(c.m.model.Key.Type, raw)
		if !ok {
			return web.Fail(errNotFound)
		}
		var key string
		err := db.Transaction(r, func(ctx context.Context) error {
			found, err := ofParent(c.query(ctx, user, scopeAny)).LockForUpdate().Find(ctx, parsedKey)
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
					conflictErr, err := c.buildFormConflictError(ctx, p, user, record, rel.form, currentVersion, expected, rawBody)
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
			prep, err := prepareWrite(txReq, p.locale, rel.form.fields, record)
			if err != nil {
				return err
			}
			nr, body := prep.req, prep.body
			input := c.def.Update.newInput()
			if err := mergeDeferredValidation(validateInputWithRepeaters(nr, input, rel.form.fields, body, func(req *web.Request, dst any) error {
				return validateChild(req, dst, rel.foreignKey, fk)
			}), prep.fields); err != nil {
				return err
			}
			if body == nil {
				body, err = nr.JSON[map[string]jsontext.Value]()
				if err != nil {
					return err
				}
			}
			if err := p.checkFieldRelations(nr, user, rel.form.fields, body); err != nil {
				return err
			}
			if err := c.def.Update.update(ctx, user, record, input); err != nil {
				return err
			}
			if err := model.Update(ctx, record, db.Values{rel.foreignKey.Name: fk}); err != nil {
				return err
			}
			key, err = c.inScope(ctx, user, record)
			return err
		})
		return respondOrFail(err, schema.Saved{Key: key})
	}
	record, err := c.findAmong(r, user, raw, scopeAny, ofParent)
	if err != nil {
		return web.Fail(err)
	}
	if ok, err := allowed(r, user, c.def.CanUpdate(record)); err != nil || !ok || c.def.Update == nil || c.trashed(record) {
		return web.Fail(forbiddenOr(err))
	}
	prep, err := prepareWrite(r, p.locale, rel.form.fields, record)
	if err != nil {
		return web.Fail(err)
	}
	nr, body := prep.req, prep.body
	input := c.def.Update.newInput()
	if err := mergeDeferredValidation(validateInputWithRepeaters(nr, input, rel.form.fields, body, func(req *web.Request, dst any) error {
		return validateChild(req, dst, rel.foreignKey, fk)
	}), prep.fields); err != nil {
		return web.Fail(err)
	}
	if body == nil {
		body, err = nr.JSON[map[string]jsontext.Value]()
		if err != nil {
			return web.Fail(err)
		}
	}
	if err := p.checkFieldRelations(nr, user, rel.form.fields, body); err != nil {
		return web.Fail(err)
	}
	var key string
	err = db.Transaction(r, func(ctx context.Context) error {
		if err := c.def.Update.update(ctx, user, record, input); err != nil {
			return err
		}
		if err := model.Update(ctx, record, db.Values{rel.foreignKey.Name: fk}); err != nil {
			return err
		}
		key, err = c.inScope(ctx, user, record)
		return err
	})
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(schema.Saved{Key: key})
}

// attachOptions answers GET _attach-options: up to 50 records the user may list, outside the trash and
// not joined yet, whose title matches q.
func (c *compiledResource[M, U]) attachOptions(r *web.Request, p *Panel[U], user *U, rel *compiledRelationManager, joined []string) *web.Response {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if utf8.RuneCountInString(q) > maxQueryChars {
		return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "q", Messages: []string{textSearchTooLong.in(p.locale)}}}})
	}
	title := *rel.titleColumn
	builder, err := search(r, c.query(r, user, scopeLive), c.m.model.Table, []string{title.Name}, q)
	if err != nil {
		return web.Fail(err)
	}
	// Joined records are left out: a few more are read so that a page of 50 stays full.
	records, err := builder.OrderBy(c.m.model.Table + "." + title.Name).Limit(maxChoices + len(joined)).Get(r)
	if err != nil {
		return web.Fail(err)
	}
	data := []schema.Choice{}
	for i := range records {
		v := reflect.ValueOf(&records[i]).Elem()
		key := keyText(v.FieldByIndex(c.m.model.Key.Index))
		if slices.Contains(joined, key) {
			continue
		}
		label := cell(v.FieldByIndex(title.Index))
		text := ""
		if !label.IsNull() {
			text = scalarText(label)
		}
		data = append(data, schema.Choice{Value: key, Label: text})
		if len(data) == maxChoices {
			break
		}
	}
	return web.JSON(schema.Options{Data: data})
}

// attachChild answers POST _attach: joins a record the user may list, outside the trash; another is 404.
// Attaching a joined record changes nothing.
func (c *compiledResource[M, U]) attachChild(r *web.Request, p *Panel[U], user *U, op relationOp) *web.Response {
	var in schema.AttachRequest
	if err := r.ValidateInto(&in); err != nil {
		return web.Fail(err)
	}
	if in.ID == "" {
		return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "id", Messages: []string{textChoiceNotAllowed.in(p.locale)}}}})
	}
	if _, err := c.findIn(r, user, in.ID, scopeLive); err != nil {
		return web.Fail(err)
	}
	if !slices.Contains(op.joined, in.ID) {
		key, _ := parseKey(c.m.model.Key.Type, in.ID)
		if err := db.Transaction(r, func(ctx context.Context) error { return op.attach(ctx, []any{key}) }); err != nil {
			return web.Fail(err)
		}
	}
	return web.JSON(relationDone(attachedTitle(p.locale, c.m.label)))
}

// detachChild answers POST _detach: 1 to 100 joined records the user may see, all in one transaction; one
// that is not joined or out of sight is 404 for the whole batch. Only the join table changes.
func (c *compiledResource[M, U]) detachChild(r *web.Request, p *Panel[U], user *U, op relationOp, among func(*model.Builder[M]) *model.Builder[M]) *web.Response {
	var in schema.DetachRequest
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
	keys := make([]any, 0, len(ids))
	for _, id := range ids {
		if _, err := c.findAmong(r, user, id, scopeAny, among); err != nil {
			return web.Fail(err)
		}
		key, _ := parseKey(c.m.model.Key.Type, id)
		keys = append(keys, key)
	}
	if err := db.Transaction(r, func(ctx context.Context) error { return op.detach(ctx, keys) }); err != nil {
		return web.Fail(err)
	}
	return web.JSON(relationDone(detachedTitle(p.locale, len(ids), c.m.label)))
}

func relationDone(title string) schema.ActionResult {
	return schema.ActionResult{Notification: schema.Notification{Status: schema.NotificationSuccess, Title: title}}
}

// relationSchemas are the relation managers of m shown on a record's edit page (or view page, read-only
// unless the relation allows writes there) whose child resource the user may list; mayUpdate is the
// parent's CanUpdate, and parent is the loaded parent record (*M) used for dynamic empty-state actions.
func (p *Panel[U]) relationSchemas(ctx context.Context, user *U, m *resourceMeta, parent any, mayUpdate, onView bool) ([]schema.RelationManager, error) {
	var out []schema.RelationManager
	for _, rel := range m.relations {
		if !onView && rel.hiddenOnEdit {
			continue
		}
		child := p.findResource(rel.childSlug)
		if child == nil {
			continue
		}
		if ok, err := child.canViewAny(ctx, user); err != nil {
			return nil, err
		} else if !ok {
			continue
		}
		writes := mayUpdate && (!onView || rel.allowOnView)
		var can schema.RelationCan
		if rel.kind == schema.RelationKindBelongsToMany {
			can.Attach, can.Detach = writes, writes
		} else if writes && rel.form != nil && child.meta().creates {
			creates, err := child.canCreate(ctx, user)
			if err != nil {
				return nil, err
			}
			can.Create = creates
		}
		rm := rel.schema(can)
		var err error
		if rm.Table, err = p.gateTableForUser(ctx, user, rel.table, rm.Table); err != nil {
			return nil, err
		}
		if !writes {
			rm.Table.Reorderable = false
		}
		if rel.hasEmptyAction && rm.Table.EmptyState != nil {
			es := *rm.Table.EmptyState
			es.Action = nil
			if rawURL := rel.emptyActionURL.eval(parent); rawURL != "" {
				if isSafeRelativeURL(rawURL) {
					es.Action = &schema.EmptyStateAction{
						Label: rel.emptyActionLabel,
						URL:   rawURL,
					}
				} else {
					slog.WarnContext(ctx, "tinoleaf: ignored unsafe relation empty-state action URL", "resource", m.slug, "relation", rel.name, "url", rawURL)
				}
			}
			rm.Table.EmptyState = &es
		}
		out = append(out, rm)
	}
	return out, nil
}
