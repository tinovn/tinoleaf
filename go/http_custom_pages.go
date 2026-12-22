package tinoleaf

import (
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"maps"
	"strings"
	"time"
	"unicode/utf8"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/fold"
	"github.com/tinovn/tinoleaf/go/schema"
)

// customPageTableRows answers GET {path}/_pages/{page}/_tables/{block}:
// 404 for unknown page/block, 403 when page.CanAccess or target resource CanViewAny denies (before query params),
// then paginated rows through Resource.Query(user) + PageTable.Narrow.
func (p *Panel[U]) customPageTableRows(r *web.Request) *web.Response {
	user := auth.User[U](r)
	cp := p.findCustomPage(r.PathValue("page"))
	if cp == nil {
		return web.Fail(errNotFound)
	}
	tbl := cp.findTable(r.PathValue("block"))
	if tbl == nil {
		return web.Fail(errNotFound)
	}
	if ok, err := cp.allows(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	return tbl.rows(r, p, user)
}

// customPageFormShow answers GET {path}/_pages/{page}/_forms/{block}:
// 404 for unknown page/block, 403 when page.CanAccess denies, then normalized Record with key = block id.
func (p *Panel[U]) customPageFormShow(r *web.Request) *web.Response {
	user := auth.User[U](r)
	cp := p.findCustomPage(r.PathValue("page"))
	if cp == nil {
		return web.Fail(errNotFound)
	}
	fb := cp.findForm(r.PathValue("block"))
	if fb == nil {
		return web.Fail(errNotFound)
	}
	if ok, err := cp.allows(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	rec, _, err := fb.fillRecord(r, p, user)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(*rec)
}

// customPageFormSave answers PUT {path}/_pages/{page}/_forms/{block}:
// 404 for unknown page/block, 403 when page.CanAccess or block.CanSave denies (before body/validation: 403 beats 413/422),
// 413 when body > 256 KB, 422 on validation/relation/options errors, then 200 ActionResult.
func (p *Panel[U]) customPageFormSave(r *web.Request) *web.Response {
	user := auth.User[U](r)
	cp := p.findCustomPage(r.PathValue("page"))
	if cp == nil {
		return web.Fail(errNotFound)
	}
	fb := cp.findForm(r.PathValue("block"))
	if fb == nil {
		return web.Fail(errNotFound)
	}
	if ok, err := cp.allows(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	if ok, err := fb.allowsSave(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	return fb.saveForm(r, p, cp.slug, user)
}

// customPageFormOptions answers GET {path}/_pages/{page}/_forms/{block}/_options/{field}?q=&action=:
// relationship choices for a PageForm field (or a custom page header action dialog field when ?action= is given).
func (p *Panel[U]) customPageFormOptions(r *web.Request) *web.Response {
	user := auth.User[U](r)
	cp := p.findCustomPage(r.PathValue("page"))
	if cp == nil {
		return web.Fail(errNotFound)
	}
	fieldName := r.PathValue("field")
	query := r.URL.Query()
	var rel *compiledRelation
	if query.Has("action") {
		act := cp.findHeaderAction(query.Get("action"))
		if act == nil {
			return web.Fail(errNotFound)
		}
		for _, f := range act.fields {
			if f.name == fieldName && f.relation != nil {
				rel = f.relation
				break
			}
		}
		if rel == nil {
			return web.Fail(errNotFound)
		}
		if ok, err := cp.allows(r, user); err != nil || !ok {
			return web.Fail(forbiddenOr(err))
		}
		if act.canRunHeader == nil {
			return web.Fail(errForbidden)
		}
		if ok, err := act.canRunHeader(r, user); err != nil || !ok {
			return web.Fail(forbiddenOr(err))
		}
	} else {
		fb := cp.findForm(r.PathValue("block"))
		if fb == nil {
			return web.Fail(errNotFound)
		}
		for _, f := range fb.form.fields {
			if f.name == fieldName && f.relation != nil {
				rel = f.relation
				break
			}
		}
		if rel == nil {
			return web.Fail(errNotFound)
		}
		if ok, err := cp.allows(r, user); err != nil || !ok {
			return web.Fail(forbiddenOr(err))
		}
	}
	target := p.resourceOf(rel.target.Type)
	if target == nil {
		return web.Fail(errNotFound)
	}
	if ok, err := target.canViewAny(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	q := query.Get("q")
	if utf8.RuneCountInString(q) > maxQueryChars {
		return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "q", Messages: []string{textSearchTooLong.in(p.locale)}}}})
	}
	choices, err := target.choices(r, user, rel.title, q)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(schema.Options{Data: choices})
}

// customPageFormOptionsPost answers POST {path}/_pages/{page}/_forms/{block}/_options/{field_path}:
// dependent OptionsUsing choices for a PageForm field (or header action dialog when body contains "action").
func (p *Panel[U]) customPageFormOptionsPost(r *web.Request) *web.Response {
	user := auth.User[U](r)
	cp := p.findCustomPage(r.PathValue("page"))
	if cp == nil {
		return web.Fail(errNotFound)
	}
	blockID := r.PathValue("block")
	fieldPath := r.PathValue("field_path")
	fb := cp.findForm(blockID)
	if fb == nil && blockID != "_actions" {
		return web.Fail(errNotFound)
	}
	if ok, err := cp.allows(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}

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

	var fields []compiledField
	if rawAct, ok := rawBody["action"]; ok {
		var actionName string
		if rawAct.Kind() != '"' || json.Unmarshal(rawAct, &actionName) != nil {
			return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "action", Messages: []string{textOptionsKeyInvalid.in(p.locale)}}}})
		}
		if actionName == "" {
			return web.Fail(errNotFound)
		}
		act := cp.findHeaderAction(actionName)
		if act == nil {
			return web.Fail(errNotFound)
		}
		if act.canRunHeader == nil {
			return web.Fail(errForbidden)
		}
		if ok, err := act.canRunHeader(r, user); err != nil || !ok {
			return web.Fail(forbiddenOr(err))
		}
		fields = act.fields
	} else {
		if fb == nil {
			return web.Fail(errNotFound)
		}
		fields = fb.form.fields
	}

	field, ok := fieldAtPath(fields, fieldPath)
	if !ok || field.optionsUsing == nil {
		return web.Fail(errNotFound)
	}

	formMap, itemMap, itemIndex, q, invalid := parseOptionsRequestBody(p.locale, rawBody)
	if len(invalid) > 0 {
		return web.Fail(&web.InputError{Fields: invalid})
	}

	choices, err := field.optionsUsing.call(r, user, p.locale, "", formMap, itemMap, itemIndex, q)
	if err != nil {
		laravel.Report(r, fmt.Errorf("Tinoleaf options `%s.%s.%s`: %w", cp.slug, blockID, fieldPath, err))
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

// customPageAction answers POST {path}/_pages/{page}/_actions/{action}:
// 404 for unknown page/action (or link action), 403 when page.CanAccess or action.CanRun denies
// (checked before reading or validating body so 403 always beats 422), 422 on reason/dialog fields,
// then runs the handler in one transaction and returns 200 ActionResult.
func (p *Panel[U]) customPageAction(r *web.Request) *web.Response {
	user := auth.User[U](r)
	cp := p.findCustomPage(r.PathValue("page"))
	if cp == nil {
		return web.Fail(errNotFound)
	}
	action := cp.findHeaderAction(r.PathValue("action"))
	if action == nil || action.isLink() {
		return web.Fail(errNotFound)
	}
	if ok, err := cp.allows(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	if action.canRunHeader == nil {
		return web.Fail(errForbidden)
	}
	if ok, err := action.canRunHeader(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}

	body, err := r.JSON[actionBody]()
	if err != nil {
		return web.Fail(err)
	}
	reason := strings.TrimSpace(body.Reason)
	length := utf8.RuneCountInString(reason)
	if length > maxReasonChars {
		return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "reason", Messages: []string{textReasonTooLong.in(p.locale)}}}})
	}
	if confirm := action.schema.Confirm; confirm != nil && confirm.Kind == schema.ActionConfirmKindReason {
		minimum := max(confirm.MinReason, 1)
		if length < minimum {
			return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "reason", Messages: []string{reasonTooShort(p.locale, minimum)}}}})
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
		modified, prepFields, err = prepareFieldMap(p.locale, action.fields, data, nil, false, "data.")
		if err != nil {
			return web.Fail(err)
		}
		if modified {
			rawBody, err := r.JSON[map[string]jsontext.Value]()
			if err != nil {
				return web.Fail(err)
			}
			if rawBody == nil {
				rawBody = map[string]jsontext.Value{}
			}
			encodedData, err := json.Marshal(data)
			if err != nil {
				return web.Fail(err)
			}
			rawBody["data"] = jsontext.Value(encodedData)
			nr, err = rewriteJSONRequest(r, rawBody)
			if err != nil {
				return web.Fail(err)
			}
		}
	}
	input, err := decodeActionInput(nr, action)
	if err = mergeDeferredValidation(err, prepFields); err != nil {
		return web.Fail(err)
	}
	if err := p.checkFieldRelations(nr, user, action.fields, data); err != nil {
		return web.Fail(err)
	}
	if err := p.checkFieldOptions(nr, user, cp.slug+"."+action.name, action.fields, "", data, nil, false, prepFields, "data."); err != nil {
		return failOrOptionsError(err)
	}

	tz, err := time.LoadLocation(p.timezone)
	if err != nil {
		return web.Fail(err)
	}
	var outcome ActionOutcome
	err = db.Transaction(r, func(ctx context.Context) error {
		var runErr error
		outcome, runErr = action.runHeader(ctx, user, p.locale, tz, reason, input)
		return runErr
	})
	if err != nil {
		return web.Fail(err)
	}
	result := outcome.Result()
	result.FillForm = nil
	return web.JSON(result)
}
