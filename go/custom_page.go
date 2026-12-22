package tinoleaf

import (
	"bytes"
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"io"
	"maps"
	"net/http"
	"reflect"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/internal/commands"
	"github.com/tinovn/tinoleaf/go/schema"
)

const maxPageFormBodyBytes = 256 * 1024

// PageFormContext is passed to PageForm.Fill and PageForm.Save callbacks: the request context
// (for database queries, cache calls, and transactions), the signed-in user, panel locale, and panel time zone.
type PageFormContext[U any] struct {
	context.Context
	User     *U
	Locale   Locale
	Timezone *time.Location
}

type customPageBlockDecl[U auth.Authenticatable] struct {
	widgetID    string
	widgetTitle string
	widgets     []Widget[U]
	hasWidgets  bool
	table       PageTableOf[U]
	form        PageFormOf[U]
}

// CustomPage declares a standalone panel page (schema v1.14 `kind: "custom"`) served under `{path}/{slug}`
// without binding the page itself to a single resource model. Build it with NewCustomPage and register it
// on a panel with Panel.CustomPage.
type CustomPage[U auth.Authenticatable] struct {
	slug               string
	title              string
	icon               schema.Icon
	description        string
	descriptionSet     bool
	hiddenInNavigation bool
	canAccess          auth.Ability[U]
	navigationBadge    func(ctx context.Context, user *U) (int64, error)
	headerActions      []HeaderActionDef
	blocks             []customPageBlockDecl[U]
}

// NewCustomPage returns a standalone custom page with URL slug and page heading title, defaulting to
// schema.IconDoc. CanAccess is required (deny-by-default at Panel.check).
func NewCustomPage[U auth.Authenticatable](slug, title string) *CustomPage[U] {
	return &CustomPage[U]{
		slug:  slug,
		title: title,
		icon:  schema.IconDoc,
	}
}

// Icon sets the two-tone sidebar navigation icon of the custom page.
func (p *CustomPage[U]) Icon(icon schema.Icon) *CustomPage[U] {
	p.icon = icon
	return p
}

// Description sets the subtitle shown below the page heading (1 to 240 characters).
func (p *CustomPage[U]) Description(description string) *CustomPage[U] {
	p.description = description
	p.descriptionSet = true
	return p
}

// HiddenInNavigation omits the page from sidebar and cluster menus while keeping its routes and policy checks active.
func (p *CustomPage[U]) HiddenInNavigation() *CustomPage[U] {
	p.hiddenInNavigation = true
	return p
}

// CanAccess sets the authorization policy required to view or interact with any endpoint of this page.
// Required: omitting CanAccess fails Panel.check at startup.
func (p *CustomPage[U]) CanAccess(ability auth.Ability[U]) *CustomPage[U] {
	p.canAccess = ability
	return p
}

// NavigationBadge computes an integer badge shown next to the page's navigation item when greater than zero.
func (p *CustomPage[U]) NavigationBadge(fn func(ctx context.Context, user *U) (int64, error)) *CustomPage[U] {
	p.navigationBadge = fn
	return p
}

// HeaderAction appends a custom page-header action (NewHeaderAction or NewHeaderActionWithInput).
func (p *CustomPage[U]) HeaderAction(action HeaderActionDef) *CustomPage[U] {
	p.headerActions = append(p.headerActions, action)
	return p
}

// Widgets appends an untitled widget group block with block slug id and one or more widgets.
func (p *CustomPage[U]) Widgets(id string, widgets ...Widget[U]) *CustomPage[U] {
	p.blocks = append(p.blocks, customPageBlockDecl[U]{
		widgetID:   id,
		widgets:    widgets,
		hasWidgets: true,
	})
	return p
}

// WidgetsTitled appends a titled widget group block with block slug id, heading title, and one or more widgets.
func (p *CustomPage[U]) WidgetsTitled(id, title string, widgets ...Widget[U]) *CustomPage[U] {
	p.blocks = append(p.blocks, customPageBlockDecl[U]{
		widgetID:    id,
		widgetTitle: title,
		widgets:     widgets,
		hasWidgets:  true,
	})
	return p
}

// Table appends a read-only resource-backed PageTable block to the custom page.
func (p *CustomPage[U]) Table(block PageTableOf[U]) *CustomPage[U] {
	p.blocks = append(p.blocks, customPageBlockDecl[U]{table: block})
	return p
}

// Form appends a standalone typed PageForm block to the custom page.
func (p *CustomPage[U]) Form(block PageFormOf[U]) *CustomPage[U] {
	p.blocks = append(p.blocks, customPageBlockDecl[U]{form: block})
	return p
}

// PageTableOf is a resource-backed table block accepted by CustomPage.Table. Build one with NewPageTable.
type PageTableOf[U auth.Authenticatable] interface {
	compilePageTable(pageSlug string, resources []resourceRuntime[U], models map[reflect.Type]bool) (compiledPageTableRuntime[U], error)
	pageTableMarker(U)
}

type compiledPageTableRuntime[U auth.Authenticatable] interface {
	blockID() string
	canViewAny(ctx context.Context, user *U) (bool, error)
	compiledTable() *compiledTable
	schemaBlock(ctx context.Context, p *Panel[U], user *U) (schema.CustomPageTableBlock, error)
	rows(r *web.Request, p *Panel[U], user *U) *web.Response
}

// PageTable declares a read-only embedded table block backed by a registered Resource[M, U]'s Query(user)
// and CanViewAny policy, optionally narrowed further by Narrow.
type PageTable[M any, U auth.Authenticatable] struct {
	id             string
	title          string
	description    string
	descriptionSet bool
	resource       ResourceOf[U]
	narrow         func(q *model.Builder[M], user *U) *model.Builder[M]
	tableFn        func(p *M) *Table
}

// NewPageTable returns a read-only table block with block slug id and card heading title backed by resource.
// The target resource must also be registered on the same panel with Panel.Resource.
func NewPageTable[M any, U auth.Authenticatable](id, title string, resource ResourceOf[U]) *PageTable[M, U] {
	return &PageTable[M, U]{
		id:       id,
		title:    title,
		resource: resource,
	}
}

// Description sets the optional supporting line under the table card heading (1 to 240 characters).
func (b *PageTable[M, U]) Description(description string) *PageTable[M, U] {
	b.description = description
	b.descriptionSet = true
	return b
}

// Narrow adds an extra AND-grouped filter after the target resource's Query(user) and live soft-delete scope.
// It runs inside WhereGroup so it can only narrow, never widen, the resource's scope.
func (b *PageTable[M, U]) Narrow(fn func(q *model.Builder[M], user *U) *model.Builder[M]) *PageTable[M, U] {
	b.narrow = fn
	return b
}

// Table declares the columns, filters, default sort, page size, and read-only row actions (ViewAction / EditAction)
// of this table block, using field pointers on prototype p.
func (b *PageTable[M, U]) Table(fn func(p *M) *Table) *PageTable[M, U] {
	b.tableFn = fn
	return b
}

func (b *PageTable[M, U]) pageTableMarker(U) {}

type compiledPageTable[M any, U auth.Authenticatable] struct {
	id          string
	title       string
	description string
	runtime     *compiledResource[M, U]
	table       *compiledTable
	narrow      func(q *model.Builder[M], user *U) *model.Builder[M]
	hasView     bool
}

func (c *compiledPageTable[M, U]) blockID() string { return c.id }

func (c *compiledPageTable[M, U]) canViewAny(ctx context.Context, user *U) (bool, error) {
	return c.runtime.canViewAny(ctx, user)
}

func (c *compiledPageTable[M, U]) compiledTable() *compiledTable { return c.table }

func (c *compiledPageTable[M, U]) schemaBlock(ctx context.Context, p *Panel[U], user *U) (schema.CustomPageTableBlock, error) {
	gated, err := p.gateTableForUser(ctx, user, c.table, c.table.schema)
	if err != nil {
		return schema.CustomPageTableBlock{}, err
	}
	gated.QuickView = false
	gated.Customizable = c.table.buildCustomizableSpec(p.tablePreferences)
	return schema.CustomPageTableBlock{
		ID:          c.id,
		Title:       c.title,
		Description: c.description,
		Resource:    c.runtime.m.slug,
		Table:       gated,
	}, nil
}

func (c *compiledPageTable[M, U]) rows(r *web.Request, p *Panel[U], user *U) *web.Response {
	if ok, err := c.runtime.canViewAny(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	// PageTable blocks in 0.3.0 read live rows only; reject ?trashed=with|only with 422 even when the
	// underlying resource supports soft deletes.
	if trashed := r.URL.Query().Get("trashed"); trashed != "" && trashed != "without" {
		return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "trashed", Messages: []string{textUnknownTrashed.in(p.locale)}}}})
	}
	var nilNarrow bool
	var narrowFn func(*model.Builder[M]) *model.Builder[M]
	if c.narrow != nil {
		narrowFn = func(q *model.Builder[M]) *model.Builder[M] {
			return q.WhereGroup(func(g *model.Builder[M]) *model.Builder[M] {
				next := c.narrow(g, user)
				if next == nil {
					nilNarrow = true
					return g
				}
				return next
			})
		}
	}
	builder, err := c.runtime.listQuery(r, p, user, c.table, narrowFn)
	if err != nil {
		return web.Fail(err)
	}
	if nilNarrow {
		return web.Fail(fmt.Errorf("page table `%s`: Narrow returned nil builder", c.id))
	}
	page, err := builder.Paginate(r, r.Page(pageSize(r.URL.Query().Get("per_page"), c.table.schema.PerPage)))
	if err != nil {
		return web.Fail(err)
	}
	var summaries map[string]schema.ColumnSummaryValue
	if page.Total() > 0 {
		summaries, err = c.runtime.computeSummaries(r, builder, c.table.columns)
		if err != nil {
			return web.Fail(err)
		}
	}
	items := page.Items()
	projected, err := c.runtime.project(r, p, user, c.table.columns, items)
	if err != nil {
		return web.Fail(err)
	}
	// Override _can.view according to whether this embedded table block declares ViewAction, and clear
	// custom row actions since PageTable is read-only.
	for i := range items {
		projected[i].Can.Actions = nil
		projected[i].ActionURLs = nil
		if c.hasView {
			canView, err := allowed(r, user, c.runtime.def.CanView(&items[i]))
			if err != nil {
				return web.Fail(err)
			}
			projected[i].Can.View = canView
		} else {
			projected[i].Can.View = false
		}
	}
	idx := 0
	mapped := page.Map(func(M) schema.Row { idx++; return projected[idx-1] })
	return rowsJSONResponse(mapped, summaries)
}

// PageFormOf is a standalone typed form block accepted by CustomPage.Form. Build one with NewPageForm.
type PageFormOf[U auth.Authenticatable] interface {
	compilePageForm(pageSlug string, userType reflect.Type, models map[reflect.Type]bool) (*compiledPageForm[U], error)
	pageFormMarker(U)
}

// PageForm declares a standalone typed form block on a CustomPage whose initial state comes from Fill and
// whose submissions validate into In before running Save.
type PageForm[In any, U auth.Authenticatable] struct {
	id             string
	title          string
	description    string
	descriptionSet bool
	submitLabel    string
	submitLabelSet bool
	canSave        auth.Ability[U]
	formFn         func(f *Form) *Form
	fill           func(ctx PageFormContext[U]) (map[string]any, error)
	save           func(ctx PageFormContext[U], input In) (ActionOutcome, error)
}

// NewPageForm returns a standalone form block with block slug id and card heading title validating into In.
// When Save is set, CanSave is required (deny-by-default at Panel.check).
func NewPageForm[In any, U auth.Authenticatable](id, title string) *PageForm[In, U] {
	return &PageForm[In, U]{
		id:    id,
		title: title,
	}
}

// Description sets the optional supporting line under the form card heading (1 to 240 characters).
func (b *PageForm[In, U]) Description(description string) *PageForm[In, U] {
	b.description = description
	b.descriptionSet = true
	return b
}

// SubmitLabel overrides the save button label of this form block (1 to 60 characters).
func (b *PageForm[In, U]) SubmitLabel(label string) *PageForm[In, U] {
	b.submitLabel = label
	b.submitLabelSet = true
	return b
}

// CanSave sets the authorization policy deciding who may submit changes to this form block.
// Required whenever Save is configured; when CanSave denies a user, the renderer displays the form read-only
// (`can_save: false`) and PUT returns 403 before reading or validating any input.
func (b *PageForm[In, U]) CanSave(ability auth.Ability[U]) *PageForm[In, U] {
	b.canSave = ability
	return b
}

// Form configures the sections, tabs, fieldsets, and untyped fields (`NewInput*`) of this form block.
func (b *PageForm[In, U]) Form(fn func(f *Form) *Form) *PageForm[In, U] {
	b.formFn = fn
	return b
}

// Fill loads the current values of the form's declared fields for GET and for locked/conditional field
// evaluation during PUT. Undeclared or credential keys in the returned map are stripped automatically.
func (b *PageForm[In, U]) Fill(fn func(ctx PageFormContext[U]) (map[string]any, error)) *PageForm[In, U] {
	b.fill = fn
	return b
}

// Save handles a validated submission of In and returns the toast/redirect ActionOutcome.
func (b *PageForm[In, U]) Save(fn func(ctx PageFormContext[U], input In) (ActionOutcome, error)) *PageForm[In, U] {
	b.save = fn
	return b
}

func (b *PageForm[In, U]) pageFormMarker(U) {}

type compiledPageForm[U auth.Authenticatable] struct {
	id          string
	title       string
	description string
	submitLabel string
	canSave     auth.Ability[U]
	hasSave     bool
	form        *compiledForm
	fill        func(ctx PageFormContext[U]) (map[string]any, error)
	newInput    func() any
	runSave     func(ctx PageFormContext[U], input any) (ActionOutcome, error)
}

func (f *compiledPageForm[U]) allowsSave(ctx context.Context, user *U) (bool, error) {
	if !f.hasSave || f.canSave == nil {
		return false, nil
	}
	return allowed(ctx, user, f.canSave)
}

func (f *compiledPageForm[U]) schemaBlock(ctx context.Context, user *U) (schema.CustomPageFormBlock, error) {
	canSave, err := f.allowsSave(ctx, user)
	if err != nil {
		return schema.CustomPageFormBlock{}, err
	}
	return schema.CustomPageFormBlock{
		ID:          f.id,
		Title:       f.title,
		Description: f.description,
		Form:        f.form.schema,
		SubmitLabel: f.submitLabel,
		CanSave:     canSave,
	}, nil
}

func (f *compiledPageForm[U]) formContext(ctx context.Context, p *Panel[U], user *U) (PageFormContext[U], error) {
	tz, err := time.LoadLocation(p.timezone)
	if err != nil {
		return PageFormContext[U]{}, err
	}
	return PageFormContext[U]{
		Context:  ctx,
		User:     user,
		Locale:   p.locale,
		Timezone: tz,
	}, nil
}

func (f *compiledPageForm[U]) fillRecord(r *web.Request, p *Panel[U], user *U) (*schema.Record, map[string]jsontext.Value, error) {
	pctx, err := f.formContext(r, p, user)
	if err != nil {
		return nil, nil, err
	}
	var rawMap map[string]any
	if f.fill != nil {
		rawMap, err = f.fill(pctx)
		if err != nil {
			return nil, nil, err
		}
	}
	canSave, err := f.allowsSave(r, user)
	if err != nil {
		return nil, nil, err
	}
	out := &schema.Record{
		Key:  f.id,
		Data: make(map[string]schema.FieldValue, len(f.form.fields)),
		Can:  schema.RowCan{Update: canSave},
	}
	heldState := make(map[string]jsontext.Value, len(f.form.fields))
	for _, field := range f.form.fields {
		// Never serialize credential fields even if somehow present.
		if commands.SensitiveReason(field.name, false, false, false) == commands.ReasonCredential {
			continue
		}
		var raw any
		if rawMap != nil {
			raw = rawMap[field.name]
		}
		fv := normalizePageFormValue(field, raw)
		if sc, ok := fv.AsScalar(); ok {
			if isSelectOrRadio(field.node) && !sc.IsNull() {
				sc = schema.String(scalarText(sc))
				fv = sc.FieldValue()
			}
			if field.relation != nil && !sc.IsNull() {
				key := scalarText(sc)
				titles, err := p.relatedTitles(r, user, field.relation, []string{key})
				if err != nil {
					return nil, nil, err
				}
				if title, ok := titles[key]; ok && !title.IsNull() {
					if out.Labels == nil {
						out.Labels = map[string]string{}
					}
					out.Labels[field.name] = scalarText(title)
				}
			}
		} else if keys, ok := fv.AsStrings(); ok && field.relation != nil && len(keys) > 0 {
			titles, err := p.relatedTitles(r, user, field.relation, keys)
			if err != nil {
				return nil, nil, err
			}
			for key, title := range titles {
				if title.IsNull() {
					continue
				}
				if out.MultiLabels == nil {
					out.MultiLabels = map[string]map[string]string{}
				}
				if out.MultiLabels[field.name] == nil {
					out.MultiLabels[field.name] = map[string]string{}
				}
				out.MultiLabels[field.name][key] = scalarText(title)
			}
		}
		out.Data[field.name] = fv
		if b, err := json.Marshal(fv); err == nil {
			heldState[field.name] = jsontext.Value(b)
		} else {
			heldState[field.name] = jsontext.Value("null")
		}
	}
	return out, heldState, nil
}

func normalizePageFormValue(field compiledField, raw any) schema.FieldValue {
	if raw == nil {
		if field.repeater != nil {
			return schema.RepeaterItems(nil)
		}
		return schema.Null().FieldValue()
	}
	if field.jsonField {
		if s, ok := raw.(string); ok {
			return schema.String(s).FieldValue()
		}
		b, err := json.Marshal(raw)
		if err != nil {
			return schema.Null().FieldValue()
		}
		return schema.String(string(b)).FieldValue()
	}
	if field.repeater != nil {
		if items, ok := raw.([]schema.RepeaterItem); ok {
			return schema.RepeaterItems(items)
		}
		b, err := json.Marshal(raw)
		if err != nil {
			return schema.RepeaterItems(nil)
		}
		var items []schema.RepeaterItem
		if err := json.Unmarshal(b, &items); err != nil {
			return schema.RepeaterItems(nil)
		}
		return schema.RepeaterItems(items)
	}
	if fv, ok := toFieldValue(raw); ok {
		return fv
	}
	return schema.Null().FieldValue()
}

func (f *compiledPageForm[U]) saveForm(r *web.Request, p *Panel[U], pageSlug string, user *U) *web.Response {
	if r.Request != nil && r.Request.ContentLength > maxPageFormBodyBytes {
		return web.Fail(&web.Error{Status: http.StatusRequestEntityTooLarge, Message: "Form payload exceeds 256 KB."})
	}
	var rawBytes []byte
	if r.Request != nil && r.Request.Body != nil {
		var err error
		rawBytes, err = io.ReadAll(io.LimitReader(r.Request.Body, maxPageFormBodyBytes+1))
		if err != nil {
			return web.Fail(err)
		}
		if len(rawBytes) > maxPageFormBodyBytes {
			return web.Fail(&web.Error{Status: http.StatusRequestEntityTooLarge, Message: "Form payload exceeds 256 KB."})
		}
		r.Request.Body = io.NopCloser(bytes.NewReader(rawBytes))
	}

	var body map[string]jsontext.Value
	if len(bytes.TrimSpace(rawBytes)) == 0 {
		body = map[string]jsontext.Value{}
	} else {
		if err := json.Unmarshal(rawBytes, &body); err != nil || body == nil {
			return web.Fail(&web.Error{Status: http.StatusBadRequest, Message: "Invalid JSON body."})
		}
	}

	_, heldState, err := f.fillRecord(r, p, user)
	if err != nil {
		return web.Fail(err)
	}

	fields := f.form.fields
	prepBody := maps.Clone(body)
	_, prepFields, err := prepareFieldMap(p.locale, fields, prepBody, heldState, true, "")
	if err != nil {
		return web.Fail(err)
	}
	// Restore visible locked (`disabled` or `disabled_when` = true) fields from heldState so client
	// tampering is discarded while full-struct input validation sees the server's current value.
	for _, field := range fields {
		if prepFields.skipped[field.name] && !prepFields.hidden[field.name] {
			if heldVal, ok := heldState[field.name]; ok && len(heldVal) > 0 && heldVal.Kind() != 'n' {
				prepBody[field.name] = heldVal
			} else {
				delete(prepBody, field.name)
			}
		}
	}

	nr, err := rewriteJSONRequest(r, prepBody)
	if err != nil {
		return web.Fail(err)
	}

	input := f.newInput()
	if err := mergeDeferredValidation(validateInputWithRepeaters(nr, input, fields, prepBody, func(req *web.Request, dst any) error {
		return req.ValidateInto(dst)
	}), prepFields); err != nil {
		return web.Fail(err)
	}
	if err := p.checkFieldRelations(nr, user, fields, prepBody); err != nil {
		return web.Fail(err)
	}
	if fieldsHaveOptionsUsing(fields) {
		if err := p.checkFieldOptions(nr, user, pageSlug+"."+f.id, fields, f.id, prepBody, heldState, true, prepFields, ""); err != nil {
			return failOrOptionsError(err)
		}
	}

	pctx, err := f.formContext(nr, p, user)
	if err != nil {
		return web.Fail(err)
	}
	outcome, err := f.runSave(pctx, input)
	if err != nil {
		return web.Fail(err)
	}
	result := outcome.Result()
	if len(result.FillForm) > 0 {
		allowedFields := make(map[string]bool, len(fields))
		for _, field := range fields {
			allowedFields[field.name] = true
		}
		filtered := make(map[string]schema.FieldValue, len(result.FillForm))
		for k, v := range result.FillForm {
			if allowedFields[k] {
				filtered[k] = v
			}
		}
		if len(filtered) == 0 {
			result.FillForm = nil
		} else {
			result.FillForm = filtered
		}
	}
	return web.JSON(result)
}

type compiledCustomPageBlock[U auth.Authenticatable] struct {
	widgetID    string
	widgetTitle string
	widgets     []Widget[U]
	table       compiledPageTableRuntime[U]
	form        *compiledPageForm[U]
}

type compiledCustomPage[U auth.Authenticatable] struct {
	slug               string
	title              string
	icon               schema.Icon
	description        string
	hiddenInNavigation bool
	canAccess          auth.Ability[U]
	navigationBadge    func(ctx context.Context, user *U) (int64, error)
	headerActions      []*compiledAction
	blocks             []compiledCustomPageBlock[U]
}

func (cp *compiledCustomPage[U]) allows(ctx context.Context, user *U) (bool, error) {
	if cp.canAccess == nil {
		return false, nil
	}
	return allowed(ctx, user, cp.canAccess)
}

func (cp *compiledCustomPage[U]) findWidget(id string) Widget[U] {
	for _, blk := range cp.blocks {
		for _, w := range blk.widgets {
			if w.base().id == id {
				return w
			}
		}
	}
	return nil
}

func (cp *compiledCustomPage[U]) findTable(id string) compiledPageTableRuntime[U] {
	for _, blk := range cp.blocks {
		if blk.table != nil && blk.table.blockID() == id {
			return blk.table
		}
	}
	return nil
}

func (cp *compiledCustomPage[U]) findForm(id string) *compiledPageForm[U] {
	for _, blk := range cp.blocks {
		if blk.form != nil && blk.form.id == id {
			return blk.form
		}
	}
	return nil
}

func (cp *compiledCustomPage[U]) findHeaderAction(name string) *compiledAction {
	for _, act := range cp.headerActions {
		if act.name == name {
			return act
		}
	}
	return nil
}

func (cp *compiledCustomPage[U]) schemaContent(ctx context.Context, p *Panel[U], user *U) ([]schema.CustomAction, schema.CustomPageBlocks, error) {
	var actions []schema.CustomAction
	for _, act := range cp.headerActions {
		if act.canRunHeader == nil {
			continue
		}
		ok, err := act.canRunHeader(ctx, user)
		if err != nil {
			return nil, nil, err
		}
		if ok {
			actions = append(actions, act.schema)
		}
	}
	var blocks schema.CustomPageBlocks
	for _, blk := range cp.blocks {
		switch {
		case len(blk.widgets) > 0:
			var visible schema.Widgets
			for _, w := range blk.widgets {
				ok, err := p.widgetVisible(ctx, user, w)
				if err != nil {
					return nil, nil, err
				}
				if ok {
					visible = append(visible, w.node())
				}
			}
			if len(visible) > 0 {
				blocks = append(blocks, schema.CustomPageWidgetGroup{
					ID:      blk.widgetID,
					Title:   blk.widgetTitle,
					Widgets: visible,
				})
			}
		case blk.table != nil:
			ok, err := blk.table.canViewAny(ctx, user)
			if err != nil {
				return nil, nil, err
			}
			if ok {
				tb, err := blk.table.schemaBlock(ctx, p, user)
				if err != nil {
					return nil, nil, err
				}
				blocks = append(blocks, tb)
			}
		case blk.form != nil:
			fb, err := blk.form.schemaBlock(ctx, user)
			if err != nil {
				return nil, nil, err
			}
			blocks = append(blocks, fb)
		}
	}
	return actions, blocks, nil
}
