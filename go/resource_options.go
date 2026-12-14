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

// options answers GET {path}/_options/{resource}/{name}?q=&record=: the choices of a relationship select
// of the form (CanCreate; with record, CanUpdate of that record) or of a relationship select filter of
// the table (CanViewAny), read through the target resource's CanViewAny and Query(user), sorted by title.
func (c *compiledResource[M, U]) options(r *web.Request, p *Panel[U], user *U, name string) *web.Response {
	rel, err := c.relationFor(r, user, name, r.URL.Query().Get("record"), r.URL.Query().Has("record"))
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

// choices are the first records of Query(user) whose title contains q, sorted by title.
func (c *compiledResource[M, U]) choices(r *web.Request, user *U, title column, q string) ([]schema.Choice, error) {
	builder, err := search(r, c.def.Query(r, user), c.m.model.Table, []string{title.Name}, q)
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
