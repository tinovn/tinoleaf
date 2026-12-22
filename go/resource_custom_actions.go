package tinoleaf

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"maps"
	"reflect"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"go.laravel.com/db"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// maxReasonChars is the longest reason a custom action takes.
const maxReasonChars = 1000

// actionBody is the body of POST {path}/_action/{resource}/{action} for a custom action (ActionRequest),
// with data kept raw for the relationship checks.
type actionBody struct {
	Key             *string                   `json:"key"`
	IDs             []string                  `json:"ids"`
	Reason          string                    `json:"reason"`
	Data            map[string]jsontext.Value `json:"data"`
	ExpectedVersion jsontext.Value            `json:"expected_version"`
}

// customAction answers POST {path}/_action/{resource}/{action} for a custom action, checked in this order:
// the action exists (404); CanViewAny (403); the record in Query(user) (404) or the batch (422 on its size,
// 404 for the whole batch when one key is out of scope); CanRun (403, before any input is looked at); the
// reason and the dialog fields (422). The handler runs in one transaction; a single-record handler that
// moves the record out of Query(user) is rolled back with 403.
func (c *compiledResource[M, U]) customAction(r *web.Request, p *Panel[U], user *U, name string) *web.Response {
	record, bulk, header := c.findRecordAction(name), c.findBulkAction(name), c.findListHeaderAction(name)
	if record == nil && bulk == nil && header == nil {
		return web.Fail(errNotFound)
	}
	// Link actions have no server handler and always return 404 before any auth or body parsing.
	if record != nil && record.isLink() {
		return web.Fail(errNotFound)
	}
	if ok, err := c.canViewAny(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	body, err := r.JSON[actionBody]()
	if err != nil {
		return web.Fail(err)
	}
	tz, err := time.LoadLocation(p.timezone)
	if err != nil {
		return web.Fail(err)
	}
	actx := func(ctx context.Context, reason string) ActionContext[U] {
		return ActionContext[U]{Context: ctx, User: user, Locale: p.locale, Timezone: tz, Reason: reason}
	}
	switch {
	case record != nil:
		if body.Key == nil {
			return web.Fail(errNotFound)
		}
		parsedKey, ok := parseKey(c.m.model.Key.Type, *body.Key)
		if !ok {
			return web.Fail(errNotFound)
		}
		var outcome ActionOutcome
		err = db.Transaction(r, func(ctx context.Context) error {
			// Custom actions take only records outside the trash.
			q := c.query(ctx, user, scopeLive)
			if c.m.conflictCheck {
				q = q.LockForUpdate()
			}
			foundVal, err := q.Find(ctx, parsedKey)
			if db.IsNotFound(err) {
				return errNotFound
			}
			if err != nil {
				return err
			}
			found := &foundVal
			if ok, err := c.canRunRecordAction(ctx, user, record, found); err != nil || !ok {
				return forbiddenOr(err)
			}
			expected, hasExpected, err := parseExpectedVersionRaw(p.locale, body.ExpectedVersion, "expected_version")
			if err != nil {
				return err
			}
			if c.m.conflictCheck && hasExpected {
				currentVersion, err := c.computeRecordVersion(ctx, p.id, found)
				if err != nil {
					return err
				}
				if !versionsMatch(expected, currentVersion) {
					conflictErr, err := c.buildActionConflictError(ctx, p, user, found, currentVersion, expected)
					if err != nil {
						return err
					}
					return &conflictAbortError{err: conflictErr}
				}
			}
			recordKey := keyText(reflect.ValueOf(found).Elem().FieldByIndex(c.m.model.Key.Index))
			reason, input, err := c.actionInput(r.WithContext(ctx), p, user, record, body, recordKey)
			if err != nil {
				return err
			}
			var runErr error
			if outcome, runErr = c.runRecordAction(actx(ctx, reason), record, found, input); runErr != nil {
				return runErr
			}
			if _, err := c.find(ctx, user, *body.Key); err != nil {
				if err == errNotFound {
					return errForbidden
				}
				return err
			}
			return nil
		})
		if err != nil {
			return respondOrFail(err, nil)
		}
		result := outcome.Result()
		result.FillForm = c.filterFillForm(result.FillForm)
		return web.JSON(result)
	case bulk != nil:
		return c.runCustomBulk(r, p, user, bulk, body, actx)
	default:
		if ok, err := c.canRunHeaderAction(r, user, header); err != nil || !ok {
			return web.Fail(forbiddenOr(err))
		}
		reason, input, err := c.actionInput(r, p, user, header, body, "")
		if err != nil {
			return failOrOptionsError(err)
		}
		var outcome ActionOutcome
		err = db.Transaction(r, func(ctx context.Context) error {
			outcome, err = c.runHeaderAction(actx(ctx, reason), header, input)
			return err
		})
		if err != nil {
			return web.Fail(err)
		}
		result := outcome.Result()
		result.FillForm = nil
		return web.JSON(result)
	}
}

// filterFillForm keeps only keys that name a declared field of this resource's form.
func (c *compiledResource[M, U]) filterFillForm(in map[string]schema.FieldValue) map[string]schema.FieldValue {
	if len(in) == 0 || c.m.form == nil {
		return nil
	}
	allowed := make(map[string]bool, len(c.m.form.fields))
	for _, f := range c.m.form.fields {
		allowed[f.name] = true
	}
	out := make(map[string]schema.FieldValue, len(in))
	for k, v := range in {
		if allowed[k] {
			out[k] = v
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// runCustomBulk runs a bulk custom action on the records of the batch that CanRun allows; the others are
// skipped and counted in the notification. When CanRun allows none, nothing runs.
func (c *compiledResource[M, U]) runCustomBulk(r *web.Request, p *Panel[U], user *U, action *compiledAction, body actionBody, actx func(context.Context, string) ActionContext[U]) *web.Response {
	var ids []string
	for _, id := range body.IDs {
		if !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	if len(ids) < 1 || len(ids) > 100 {
		return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "ids", Messages: []string{textIdsCount.in(p.locale)}}}})
	}
	allowedRecords := make([]*M, 0, len(ids))
	for _, id := range ids {
		found, err := c.findIn(r, user, id, scopeLive)
		if err != nil {
			return web.Fail(err)
		}
		ok, err := c.canRunRecordAction(r, user, action, found)
		if err != nil {
			return web.Fail(err)
		}
		if ok {
			allowedRecords = append(allowedRecords, found)
		}
	}
	if len(allowedRecords) == 0 {
		return web.JSON(schema.ActionResult{Notification: schema.Notification{
			Status: schema.NotificationWarning, Title: textActionNoneAllowed.in(p.locale),
		}})
	}
	reason, input, err := c.actionInput(r, p, user, action, body, "")
	if err != nil {
		return failOrOptionsError(err)
	}
	var outcome ActionOutcome
	err = db.Transaction(r, func(ctx context.Context) error {
		outcome, err = c.runBulkAction(actx(ctx, reason), action, allowedRecords, input)
		return err
	})
	if err != nil {
		return web.Fail(err)
	}
	result := outcome.Result()
	result.FillForm = nil
	if skipped := len(ids) - len(allowedRecords); skipped > 0 {
		note := actionSkippedBody(p.locale, skipped)
		if result.Notification.Body != "" {
			note = result.Notification.Body + " " + note
		}
		result.Notification.Body = note
		if result.Notification.Status == schema.NotificationSuccess {
			result.Notification.Status = schema.NotificationWarning
		}
	}
	return web.JSON(result)
}

// actionInput checks what the user sent once CanRun has passed: the reason (trimmed, at most 1,000
// characters, and at least MinReason, 1 when unset, for an action whose confirmation asks for one), the
// dialog fields into the action's input type, and every relationship key against the related resource.
func (c *compiledResource[M, U]) actionInput(r *web.Request, p *Panel[U], user *U, action *compiledAction, body actionBody, recordKey string) (string, any, error) {
	reason := strings.TrimSpace(body.Reason)
	length := utf8.RuneCountInString(reason)
	if length > maxReasonChars {
		return "", nil, &web.InputError{Fields: validation.Errors{{Field: "reason", Messages: []string{textReasonTooLong.in(p.locale)}}}}
	}
	if confirm := action.schema.Confirm; confirm != nil && confirm.Kind == schema.ActionConfirmKindReason {
		minimum := max(confirm.MinReason, 1)
		if length < minimum {
			return "", nil, &web.InputError{Fields: validation.Errors{{Field: "reason", Messages: []string{reasonTooShort(p.locale, minimum)}}}}
		}
	}
	nr := r
	data := body.Data
	var prepFields preparedFields
	if fieldsNeedPrepare(action.fields) {
		if data == nil {
			data = map[string]jsontext.Value{}
		} else {
			data = maps.Clone(data)
		}
		var modified bool
		var err error
		modified, prepFields, err = prepareFieldMap(p.locale, action.fields, data, nil, false, "data.")
		if err != nil {
			return "", nil, err
		}
		if modified {
			rawBody, err := r.JSON[map[string]jsontext.Value]()
			if err != nil {
				return "", nil, err
			}
			if rawBody == nil {
				rawBody = map[string]jsontext.Value{}
			}
			encodedData, err := json.Marshal(data)
			if err != nil {
				return "", nil, err
			}
			rawBody["data"] = jsontext.Value(encodedData)
			nr, err = rewriteJSONRequest(r, rawBody)
			if err != nil {
				return "", nil, err
			}
		}
	}
	input, err := decodeActionInput(nr, action)
	if err = mergeDeferredValidation(err, prepFields); err != nil {
		return "", nil, err
	}
	if err := p.checkFieldRelations(nr, user, action.fields, data); err != nil {
		return "", nil, err
	}
	if err := p.checkFieldOptions(nr, user, c.m.slug, action.fields, recordKey, data, nil, false, prepFields, "data."); err != nil {
		return "", nil, err
	}
	return reason, input, nil
}

// decodeActionInput validates the dialog's data into the action's input type the way a form is read:
// the rules of the type, numbers and booleans from text. Errors name data.<field>.
func decodeActionInput(r *web.Request, action *compiledAction) (any, error) {
	if action.newInput == nil {
		return nil, nil
	}
	in := reflect.ValueOf(action.newInput())
	wrapper := reflect.New(reflect.StructOf([]reflect.StructField{{
		Name: "Data", Type: in.Type().Elem(), Tag: `json:"data"`,
	}}))
	if err := r.ValidateInto(wrapper.Interface()); err != nil {
		return nil, err
	}
	in.Elem().Set(wrapper.Elem().Field(0))
	return in.Interface(), nil
}
