package tinoleaf

// Security-filtered 409 RecordConflictError builders (schema/v1 1.19).
// Enforces hard redaction rules:
// - !CanView omits current_data, current_labels, current_multi_labels, and changed_fields (except PATCH /_cell).
// - Fields hidden by visible_when on the server's current state are stripped from all conflict maps.
// - Credential fields (commands.ReasonCredential) are stripped from all conflict maps.
// - Relationship targets outside TargetResource.Query(user) are filtered out (out-of-scope belongs_to FK is
//   masked to null without a label and flagged in changed_fields).

import (
	"bytes"
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"reflect"
	"slices"

	"github.com/tinovn/tinoleaf/go/internal/commands"
	"github.com/tinovn/tinoleaf/go/schema"
)

const maxConflictChangedFields = 128

func (c *compiledResource[M, U]) buildFormConflictError(
	ctx context.Context,
	p *Panel[U],
	user *U,
	record *M,
	form *compiledForm,
	currentVersion string,
	expectedVersion string,
	submitted map[string]jsontext.Value,
) (schema.RecordConflictError, error) {
	msg := textRecordConflict.in(p.locale)
	canView, err := allowed(ctx, user, c.def.CanView(record))
	if err != nil {
		return schema.RecordConflictError{}, err
	}
	if !canView || form == nil {
		return schema.RecordConflictError{
			Message:        msg,
			CurrentVersion: currentVersion,
		}, nil
	}

	v := reflect.ValueOf(record).Elem()
	recKey := keyText(v.FieldByIndex(c.m.model.Key.Index))
	isUserModel := c.m.model.Type == c.m.userType

	currentData := make(map[string]schema.FieldValue, len(form.fields))
	var currentLabels map[string]string
	var currentMultiLabels map[string]map[string]string
	rawJoins := make(map[string][]string)
	outOfScopeFK := make(map[string]bool)

	for _, f := range form.fields {
		if f.joinIndex != nil {
			allJoined, err := c.joinedKeys(ctx, record, f)
			if err != nil {
				return schema.RecordConflictError{}, err
			}
			rawJoins[f.name] = allJoined

			keys, labels, err := c.joinedTitles(ctx, p, user, record, f)
			if err != nil {
				return schema.RecordConflictError{}, err
			}
			currentData[f.name] = schema.Strings(keys)
			if len(labels) > 0 {
				if currentMultiLabels == nil {
					currentMultiLabels = map[string]map[string]string{}
				}
				currentMultiLabels[f.name] = labels
			}
			continue
		}
		if f.jsonField {
			currentData[f.name] = formatJSONFieldForRead(v.FieldByIndex(f.source.Index)).FieldValue()
			continue
		}
		if f.repeater != nil {
			currentData[f.name] = readRepeaterFieldValue(v.FieldByIndex(f.source.Index))
			continue
		}

		fv := fieldValue(v.FieldByIndex(f.source.Index))
		if sc, ok := fv.AsScalar(); ok {
			if _, isSelect := f.node.(schema.SelectField); isSelect && !sc.IsNull() {
				sc = schema.String(scalarText(sc))
			}
			if f.relation != nil && !sc.IsNull() {
				fkKey := scalarText(sc)
				titles, err := p.relatedTitles(ctx, user, f.relation, []string{fkKey})
				if err != nil {
					return schema.RecordConflictError{}, err
				}
				if title, exists := titles[fkKey]; exists {
					if !title.IsNull() {
						if currentLabels == nil {
							currentLabels = map[string]string{}
						}
						currentLabels[f.name] = scalarText(title)
					}
				} else {
					// Out of TargetResource.Query(user): mask FK to null and never leak hidden ID.
					sc = schema.Null()
					outOfScopeFK[f.name] = true
				}
			}
			fv = sc.FieldValue()
		} else if keys, ok := fv.AsStrings(); ok && f.relation != nil {
			titles, err := p.relatedTitles(ctx, user, f.relation, keys)
			if err != nil {
				return schema.RecordConflictError{}, err
			}
			scoped := make([]string, 0, len(keys))
			for _, k := range keys {
				title, exists := titles[k]
				if !exists {
					continue
				}
				scoped = append(scoped, k)
				if !title.IsNull() {
					if currentMultiLabels == nil {
						currentMultiLabels = map[string]map[string]string{}
					}
					if currentMultiLabels[f.name] == nil {
						currentMultiLabels[f.name] = map[string]string{}
					}
					currentMultiLabels[f.name][k] = scalarText(title)
				}
			}
			fv = schema.Strings(scoped)
		}
		currentData[f.name] = fv
	}

	// Evaluate visible_when on REAL unmasked server values (record columns + full rawJoins),
	// never on masked currentData where out-of-scope foreign keys were turned into null.
	hidden, err := c.evaluateRealConflictHidden(ctx, record, form.fields, rawJoins)
	if err != nil {
		return schema.RecordConflictError{}, err
	}
	blocked := make(map[string]bool)
	for _, f := range form.fields {
		if hidden[f.name] || commands.SensitiveReason(f.name, false, false, isUserModel) == commands.ReasonCredential {
			blocked[f.name] = true
		}
	}
	for name := range blocked {
		delete(currentData, name)
		delete(currentLabels, name)
		delete(currentMultiLabels, name)
		delete(outOfScopeFK, name)
	}
	if len(currentLabels) == 0 {
		currentLabels = nil
	}
	if len(currentMultiLabels) == 0 {
		currentMultiLabels = nil
	}

	derivedKey := derivedRecordVersionKey(ctx)
	nowDigests := computeGoFieldDigests(derivedKey, v, form.fields, rawJoins)
	prevDigests, hasPrev := lookupVersionSnapshot(p.id, c.m.slug, recKey, expectedVersion)

	var changedFields []string
	for _, f := range form.fields {
		if len(changedFields) >= maxConflictChangedFields {
			break
		}
		if blocked[f.name] {
			continue
		}
		var changed bool
		if hasPrev {
			changed = prevDigests[f.name] != nowDigests[f.name]
		} else {
			if outOfScopeFK[f.name] {
				changed = true
			} else if subRaw, exists := submitted[f.name]; exists {
				curRaw, _ := json.Marshal(currentData[f.name], json.Deterministic(true))
				changed = !jsonValuesEqual(subRaw, curRaw, f)
			}
		}
		if changed {
			changedFields = append(changedFields, f.name)
		}
	}

	return schema.RecordConflictError{
		Message:            msg,
		CurrentVersion:     currentVersion,
		CurrentData:        currentData,
		CurrentLabels:      currentLabels,
		CurrentMultiLabels: currentMultiLabels,
		ChangedFields:      changedFields,
	}, nil
}

func jsonValuesEqual(submitted, current []byte, f compiledField) bool {
	if _, isSelect := f.node.(schema.SelectField); isSelect && len(submitted) > 0 && submitted[0] != '"' && !bytes.Equal(submitted, []byte("null")) {
		var sc schema.Scalar
		if err := json.Unmarshal(submitted, &sc); err == nil {
			submitted, _ = json.Marshal(scalarText(sc))
		}
	}
	var a, b any
	if json.Unmarshal(submitted, &a) != nil || json.Unmarshal(current, &b) != nil {
		return bytes.Equal(submitted, current)
	}
	ca, _ := json.Marshal(a, json.Deterministic(true))
	cb, _ := json.Marshal(b, json.Deterministic(true))
	return bytes.Equal(ca, cb)
}

func (c *compiledResource[M, U]) evaluateRealConflictHidden(
	ctx context.Context,
	record *M,
	fields []compiledField,
	knownJoins map[string][]string,
) (map[string]bool, error) {
	hasVisibleWhen := slices.ContainsFunc(fields, func(f compiledField) bool {
		return f.visibleWhen != nil
	})
	if !hasVisibleWhen {
		return nil, nil
	}
	state := heldFormState(record, fields)
	for _, f := range fields {
		if f.joinIndex != nil {
			var keys []string
			if knownJoins != nil {
				keys = knownJoins[f.name]
			} else {
				var err error
				keys, err = c.joinedKeys(ctx, record, f)
				if err != nil {
					return nil, err
				}
			}
			if keys == nil {
				keys = []string{}
			}
			raw, _ := json.Marshal(keys)
			state[f.name] = raw
			continue
		}
		if _, ok := state[f.name]; !ok {
			state[f.name] = jsontext.Value("null")
		}
	}
	return evalVisibility(fields, state), nil
}

func (c *compiledResource[M, U]) buildCellConflictError(
	ctx context.Context,
	p *Panel[U],
	record *M,
	colSpec *compiledColumn,
	currentVersion string,
) (schema.RecordConflictError, error) {
	msg := textRecordConflict.in(p.locale)
	isUserModel := c.m.model.Type == c.m.userType
	colName := colSpec.source.Name

	if c.m.form != nil {
		hidden, err := c.evaluateRealConflictHidden(ctx, record, c.m.form.fields, nil)
		if err != nil {
			return schema.RecordConflictError{}, err
		}
		if hidden[colName] {
			return schema.RecordConflictError{Message: msg, CurrentVersion: currentVersion}, nil
		}
	}
	if commands.SensitiveReason(colName, false, false, isUserModel) == commands.ReasonCredential {
		return schema.RecordConflictError{Message: msg, CurrentVersion: currentVersion}, nil
	}

	v := reflect.ValueOf(record).Elem()
	cellVal := cell(v.FieldByIndex(colSpec.source.Index)).FieldValue()
	return schema.RecordConflictError{
		Message:        msg,
		CurrentVersion: currentVersion,
		CurrentData:    map[string]schema.FieldValue{colSpec.name: cellVal},
		ChangedFields:  []string{colSpec.name},
	}, nil
}

func (c *compiledResource[M, U]) buildActionConflictError(
	ctx context.Context,
	p *Panel[U],
	user *U,
	record *M,
	currentVersion string,
	expectedVersion string,
) (schema.RecordConflictError, error) {
	return c.buildFormConflictError(ctx, p, user, record, c.m.form, currentVersion, expectedVersion, nil)
}
