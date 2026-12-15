package tinoleaf

import (
	"context"
	"reflect"
	"unicode/utf8"

	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// maxChoices is the most choices _options returns.
const maxChoices = 50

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
