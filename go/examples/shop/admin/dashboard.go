package admin

import (
	"context"
	"fmt"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/date"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/admin/resources"
	"github.com/tinovn/tinoleaf/go/examples/shop/models"
)

// lowStock: below this, a product is running out.
const lowStock = 10

type (
	orderResource    = *tinoleaf.Resource[models.Order, models.User]
	customerResource = *tinoleaf.Resource[models.Customer, models.User]
	productResource  = *tinoleaf.Resource[models.Product, models.User]
	widgetContext    = tinoleaf.WidgetContext[models.User]
)

// docs:start dashboard-widgets

// Numbers is this month's revenue, orders and new customers against the same days of last month, and the
// products running out. Counts go through each resource's Query(user).
func Numbers(orders orderResource, customers customerResource, products productResource) *tinoleaf.StatsWidget[models.User] {
	return tinoleaf.NewStatsWidget[models.User]("so-lieu").
		// The numbers count orders, customers and products: only for someone who may list all three.
		CanView(func(ctx context.Context, u *models.User) error {
			for _, can := range []auth.Ability[models.User]{orders.CanViewAny, customers.CanViewAny, products.CanViewAny} {
				if err := can(ctx, u); err != nil {
					return err
				}
			}
			return nil
		}).
		Stat(tinoleaf.StatMoney("Doanh thu tháng", revenue(orders)).Icon(schema.IconCoins).Color(schema.ColorSuccess)).
		Stat(tinoleaf.StatNumber("Đơn hàng", orderCount(orders)).Icon(schema.IconClipboard).Color(schema.ColorInfo)).
		Stat(tinoleaf.StatNumber("Khách mới", newCustomers(customers)).Icon(schema.IconUsers).Color(schema.ColorNeutral)).
		Stat(tinoleaf.StatNumber("Sắp hết hàng", runningOut(products)).Icon(schema.IconCube).Color(schema.ColorWarning))
}

// LatestOrders is the five newest orders.
func LatestOrders(orders orderResource) *tinoleaf.TableWidget[models.Order, models.User] {
	return tinoleaf.NewTableWidget("don-moi", orders, 5, func(o *models.Order) []tinoleaf.Column {
		return []tinoleaf.Column{
			tinoleaf.NewTextColumn(&o.Code).Label("Đơn").Mono(),
			tinoleaf.NewTextColumn(&o.CustomerID).Label("Khách").Relationship(func(c *models.Customer) *string { return &c.Name }),
			tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng"),
			resources.StatusBadge(o),
			tinoleaf.NewDateColumn(&o.PlacedAt).Label("Lúc đặt"),
		}
	}).Title("Đơn mới nhất").Span(schema.WidgetSpanMain)
}

func revenue(orders orderResource) func(widgetContext) (tinoleaf.StatValue, error) {
	return func(ctx widgetContext) (tinoleaf.StatValue, error) {
		sum := func(p period) (int64, error) {
			return orders.Query(ctx, ctx.User).
				Where("placed_at", ">=", p.from).Where("placed_at", "<", p.to).
				WhereIn("status", []models.OrderStatus{models.OrderStatusNew, models.OrderStatusShip, models.OrderStatusPaid}).
				Sum[int64](ctx, "total")
		}
		now, before, err := both(ctx, sum)
		if err != nil {
			return tinoleaf.StatValue{}, err
		}
		return withTrend(tinoleaf.Value(now), float64(now), float64(before)).Description("so với cùng kỳ tháng trước"), nil
	}
}

func orderCount(orders orderResource) func(widgetContext) (tinoleaf.StatValue, error) {
	return func(ctx widgetContext) (tinoleaf.StatValue, error) {
		count := func(p period) (int, error) {
			return orders.Query(ctx, ctx.User).Where("placed_at", ">=", p.from).Where("placed_at", "<", p.to).Count(ctx)
		}
		now, before, err := both(ctx, count)
		if err != nil {
			return tinoleaf.StatValue{}, err
		}
		waiting, err := orders.Query(ctx, ctx.User).Where("status", "=", models.OrderStatusNew).Count(ctx)
		if err != nil {
			return tinoleaf.StatValue{}, err
		}
		return withTrend(tinoleaf.Value(now), float64(now), float64(before)).Description(fmt.Sprintf("%d chờ xử lý", waiting)), nil
	}
}

func newCustomers(customers customerResource) func(widgetContext) (tinoleaf.StatValue, error) {
	return func(ctx widgetContext) (tinoleaf.StatValue, error) {
		count := func(p period) (int, error) {
			return customers.Query(ctx, ctx.User).Where("created_at", ">=", p.from).Where("created_at", "<", p.to).Count(ctx)
		}
		now, before, err := both(ctx, count)
		if err != nil {
			return tinoleaf.StatValue{}, err
		}
		return withTrend(tinoleaf.Value(now), float64(now), float64(before)), nil
	}
}

func runningOut(products productResource) func(widgetContext) (tinoleaf.StatValue, error) {
	return func(ctx widgetContext) (tinoleaf.StatValue, error) {
		low, err := products.Query(ctx, ctx.User).Where("stock", "<", lowStock).Count(ctx)
		if err != nil {
			return tinoleaf.StatValue{}, err
		}
		out, err := products.Query(ctx, ctx.User).Where("stock", "<=", 0).Count(ctx)
		if err != nil {
			return tinoleaf.StatValue{}, err
		}
		value := tinoleaf.Value(low).Description(fmt.Sprintf("%d hết hẳn", out))
		if low > 0 {
			value = value.Badge("Cần nhập", schema.ColorWarning)
		}
		return value, nil
	}
}

// docs:end

// period is [from, to).
type period struct{ from, to time.Time }

// both runs measure over this month and over the same days of last month.
func both[N any](ctx widgetContext, measure func(period) (N, error)) (now, before N, err error) {
	this, last := months(date.Now(ctx), ctx.Timezone)
	if now, err = measure(this); err != nil {
		return now, before, err
	}
	before, err = measure(last)
	return now, before, err
}

// months is this month [start of this month, start of next month) and the same days of last month [start
// of last month, this moment a month ago), in the panel's time zone: the 14th compares with the first 14
// days of last month, not the whole month. A month ago keeps the day when last month has it and else takes
// its last day (31 March → 28 or 29 February), as the Rust version does.
func months(now time.Time, zone *time.Location) (this, last period) {
	now = now.In(zone)
	start := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, zone)
	previous := start.AddDate(0, -1, 0)
	day := min(now.Day(), previous.AddDate(0, 1, -1).Day())
	aMonthAgo := time.Date(previous.Year(), previous.Month(), day, now.Hour(), now.Minute(), now.Second(), now.Nanosecond(), zone)
	return period{start, start.AddDate(0, 1, 0)}, period{previous, aMonthAgo}
}

// withTrend adds the change in percent against last month; no chip when last month had none.
func withTrend(value tinoleaf.StatValue, now, before float64) tinoleaf.StatValue {
	if before > 0 {
		return value.Trend((now - before) / before * 100)
	}
	return value
}
