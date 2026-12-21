package tinoleaf

import (
	"context"
	"time"

	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/schema"
)

// Widget is a dashboard widget of a panel for users of type U, as Panel.Widget takes it: *StatsWidget[U]
// (numbers), *TableWidget[M, U] (the latest records of a resource), or *ChartWidget[U] (charts). Each
// loads its own data from GET {path}/_widgets/{id}, so one that fails leaves the others alone.
type Widget[U auth.Authenticatable] interface {
	// base is the widget's id, title, width and CanView.
	base() *widgetBase[U]
	// node is the widget in the dashboard page's schema.
	node() schema.Widget
	// load computes the widget's data (schema.StatsData, schema.TableWidgetData, or schema.ChartWidgetData) for ctx.User.
	load(ctx WidgetContext[U], p *Panel[U]) (any, error)
}

// WidgetContext is what a widget's closures receive: the request's context (for queries), the signed-in
// user, the panel's time zone (for "this month" or daily bucketing), the validated range key for charts,
// and the resolved dashboard period when Panel.DashboardPeriod is configured.
type WidgetContext[U any] struct {
	context.Context
	User     *U
	Timezone *time.Location
	Range    string
	Period   *ResolvedPeriod
}

// widgetBase is what every widget has.
type widgetBase[U auth.Authenticatable] struct {
	id      string
	title   string
	span    schema.WidgetSpan
	canView auth.Ability[U] // nil: everyone who may use the panel
}
