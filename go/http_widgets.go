package tinoleaf

import (
	"context"
	"fmt"
	"time"

	laravel "go.laravel.com"
	"go.laravel.com/auth"
	"go.laravel.com/date"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// widgetChecker is a widget the panel check compiles (a table widget).
type widgetChecker[U auth.Authenticatable] interface {
	check(resources []resourceRuntime[U]) error
}

// resourceWidget is a widget that also needs its resource's CanViewAny.
type resourceWidget[U auth.Authenticatable] interface {
	resourceVisible(ctx context.Context, user *U) (bool, error)
}

// Widget adds a dashboard widget, in page order: NewStatsWidget or NewTableWidget.
func (p *Panel[U]) Widget(w Widget[U]) *Panel[U] {
	p.widgets = append(p.widgets, w)
	return p
}

// checkWidgets: ids are slugs and unique across dashboard and custom pages; table widgets compile against
// the panel's resources.
func (p *Panel[U]) checkWidgets(resources []resourceRuntime[U], customPages ...*compiledCustomPage[U]) error {
	ids := map[string]bool{}
	checkOne := func(w Widget[U]) error {
		if w == nil {
			return fmt.Errorf("Tinoleaf panel `%s`: nil widget.", p.id)
		}
		id := w.base().id
		if !validSlug(id) {
			return fmt.Errorf("Tinoleaf panel `%s`: widget id `%s` must use lowercase letters, digits and `-`.", p.id, id)
		}
		if ids[id] {
			return fmt.Errorf("Tinoleaf panel `%s`: two widgets use the id `%s`.", p.id, id)
		}
		ids[id] = true
		if c, ok := w.(widgetChecker[U]); ok {
			if err := c.check(resources); err != nil {
				return fmt.Errorf("Tinoleaf panel `%s`: %w", p.id, err)
			}
		}
		return nil
	}
	for _, w := range p.widgets {
		if err := checkOne(w); err != nil {
			return err
		}
	}
	for _, cp := range customPages {
		for _, blk := range cp.blocks {
			for _, w := range blk.widgets {
				if err := checkOne(w); err != nil {
					return err
				}
			}
		}
	}
	for _, res := range resources {
		for _, ch := range res.listKPIsCharts() {
			if err := checkOne(ch); err != nil {
				return err
			}
		}
	}
	return nil
}

// widgetVisible is the widget's CanView (default: everyone who may use the panel), and for a table widget
// the resource's CanViewAny.
func (p *Panel[U]) widgetVisible(ctx context.Context, user *U, w Widget[U]) (bool, error) {
	if can := w.base().canView; can != nil {
		if ok, err := allowed(ctx, user, can); err != nil || !ok {
			return false, err
		}
	}
	if rw, ok := w.(resourceWidget[U]); ok {
		return rw.resourceVisible(ctx, user)
	}
	return true, nil
}

// visibleWidgets are the dashboard's widgets the user may see, nil when none.
func (p *Panel[U]) visibleWidgets(ctx context.Context, user *U) (schema.Widgets, error) {
	var out schema.Widgets
	for _, w := range p.widgets {
		ok, err := p.widgetVisible(ctx, user, w)
		if err != nil {
			return nil, err
		}
		if ok {
			out = append(out, w.node())
		}
	}
	return out, nil
}

// widgetData answers GET {path}/_widgets/{id} (schema/v1/http-contract.md §4): 404 for an unknown id, 403
// when the user may not see it (before ?range= is read), 422 for a range the chart does not declare (any
// range for a widget other than a chart), the data, or 500 with a plain message when it fails (the cause
// is reported once, with the widget id; a 4xx error from a closure is answered as it is).
func (p *Panel[U]) widgetData(r *web.Request) *web.Response {
	user := auth.User[U](r)
	id := r.PathValue("id")
	var w Widget[U]
	var ownerPage *compiledCustomPage[U]
	var ownerResource resourceRuntime[U]
	for _, candidate := range p.widgets {
		if candidate.base().id == id {
			w = candidate
		}
	}
	if w == nil {
		for _, cp := range p.customPages {
			if candidate := cp.findWidget(id); candidate != nil {
				w = candidate
				ownerPage = cp
				break
			}
		}
	}
	if w == nil {
		for _, res := range p.runtime {
			for _, ch := range res.listKPIsCharts() {
				if ch.base().id == id {
					w = ch
					ownerResource = res
					break
				}
			}
			if w != nil {
				break
			}
		}
	}
	if w == nil {
		return web.Fail(errNotFound)
	}
	if ownerPage != nil {
		if ok, err := ownerPage.allows(r, user); err != nil || !ok {
			return web.Fail(forbiddenOr(err))
		}
	}
	if ownerResource != nil {
		if ok, err := ownerResource.canViewAny(r, user); err != nil || !ok {
			return web.Fail(forbiddenOr(err))
		}
	}
	if ok, err := p.widgetVisible(r, user, w); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	query := r.URL.Query()
	rangeKey := query.Get("range")
	if chart, ok := w.(*ChartWidget[U]); rangeKey != "" && (!ok || !chart.ValidRange(rangeKey)) {
		return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "range", Messages: []string{textUnknownRange.in(p.locale)}}}})
	}
	location, err := time.LoadLocation(p.timezone)
	if err != nil {
		return web.Fail(err)
	}
	var resolvedPeriod *ResolvedPeriod
	reqCtx := context.Context(r)
	if p.dashboardPeriod != nil {
		resolvedPeriod, err = p.dashboardPeriod.resolve(
			date.Now(r),
			location,
			p.locale,
			periodQueryParams{
				period:  query.Get("period"),
				from:    query.Get("from"),
				to:      query.Get("to"),
				compare: query.Get("compare"),
			},
		)
		if err != nil {
			return web.Fail(err)
		}
		reqCtx = WithPeriod(reqCtx, resolvedPeriod)
	}
	data, err := w.load(WidgetContext[U]{Context: reqCtx, User: user, Timezone: location, Range: rangeKey, Period: resolvedPeriod}, p)
	if err != nil {
		if web.StatusOf(err) < 500 {
			return web.Fail(err)
		}
		laravel.Report(r, fmt.Errorf("Tinoleaf widget `%s`: %w", id, err))
		return web.JSON(map[string]string{"message": "The widget could not be loaded."}).WithStatus(500)
	}
	return web.JSON(data)
}
