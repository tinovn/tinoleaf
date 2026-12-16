package tinoleaf

// Who may ask for the choices of a field whose options come from the server (POST _options), and which
// field a path names. The checks are those of GET _options (relationFor, actionRelationFor): the form
// (CanCreate, or CanUpdate of record) or the custom action (CanViewAny, then CanRun, on record for a
// single-record action).

import (
	"context"
	"strings"
)

// optionsField is a field the user may ask the choices of. record is the record named by the request,
// once the user may update it (a form) or run the action on it; empty otherwise.
type optionsField struct {
	field  compiledField
	record string
}

// optionsFieldFor is the field at path (a field name, or names through repeaters without indexes:
// "items.condition_source") of the resource's form, or of custom action action's dialog, once the user may
// use that form or dialog.
func (c *compiledResource[M, U]) optionsFieldFor(ctx context.Context, user *U, path, record, action string) (*optionsField, error) {
	var fields []compiledField
	var err error
	if action != "" {
		fields, record, err = c.optionsActionFields(ctx, user, record, action)
	} else {
		fields, record, err = c.optionsFormFields(ctx, user, record)
	}
	if err != nil {
		return nil, err
	}
	field, ok := fieldAtPath(fields, path)
	if !ok {
		return nil, errNotFound
	}
	return &optionsField{field: field, record: record}, nil
}

func (c *compiledResource[M, U]) optionsFormFields(ctx context.Context, user *U, record string) ([]compiledField, string, error) {
	if c.m.form == nil {
		return nil, "", errNotFound
	}
	if record != "" {
		found, err := c.find(ctx, user, record)
		if err != nil {
			return nil, "", err
		}
		if ok, err := allowed(ctx, user, c.def.CanUpdate(found)); err != nil || !ok {
			return nil, "", forbiddenOr(err)
		}
		return c.m.form.fields, record, nil
	}
	if ok, err := c.canCreate(ctx, user); err != nil || !ok {
		return nil, "", forbiddenOr(err)
	}
	return c.m.form.fields, "", nil
}

func (c *compiledResource[M, U]) optionsActionFields(ctx context.Context, user *U, record, action string) ([]compiledField, string, error) {
	recordAction, bulk, header := c.findRecordAction(action), c.findBulkAction(action), c.findListHeaderAction(action)
	if recordAction == nil && bulk == nil && header == nil {
		return nil, "", errNotFound
	}
	if ok, err := c.canViewAny(ctx, user); err != nil || !ok {
		return nil, "", forbiddenOr(err)
	}
	switch {
	case recordAction != nil:
		if record == "" {
			return nil, "", errNotFound
		}
		// Custom actions take only records outside the trash, as _action does.
		found, err := c.findIn(ctx, user, record, scopeLive)
		if err != nil {
			return nil, "", err
		}
		if ok, err := c.canRunRecordAction(ctx, user, recordAction, found); err != nil || !ok {
			return nil, "", forbiddenOr(err)
		}
		return recordAction.fields, record, nil
	case bulk != nil:
		return bulk.fields, "", nil
	default:
		if ok, err := c.canRunHeaderAction(ctx, user, header); err != nil || !ok {
			return nil, "", forbiddenOr(err)
		}
		return header.fields, "", nil
	}
}

// fieldAtPath is the field path names among fields, going into repeaters segment by segment.
func fieldAtPath(fields []compiledField, path string) (compiledField, bool) {
	var found compiledField
	for i, name := range strings.Split(path, ".") {
		if i > 0 {
			if found.repeater == nil {
				return compiledField{}, false
			}
			fields = found.repeater.fields
		}
		ok := false
		for _, f := range fields {
			if f.name == name {
				found, ok = f, true
				break
			}
		}
		if !ok {
			return compiledField{}, false
		}
	}
	return found, true
}
