package admin

import (
	"context"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/date"
	"go.laravel.com/model"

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
		Span(schema.WidgetSpanFull).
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
	}).Title("Đơn mới nhất").Span(schema.WidgetSpanFull)
}

// docs:start pending-orders-widget

// PendingOrders is the five newest orders waiting for confirmation, narrowed after Orders.Query(user).
func PendingOrders(orders orderResource) *tinoleaf.TableWidget[models.Order, models.User] {
	return tinoleaf.NewTableWidget("don-cho-xac-nhan", orders, 5, func(o *models.Order) []tinoleaf.Column {
		return []tinoleaf.Column{
			tinoleaf.NewTextColumn(&o.Code).Label("Đơn").Mono(),
			tinoleaf.NewTextColumn(&o.CustomerID).Label("Khách").Relationship(func(c *models.Customer) *string { return &c.Name }),
			tinoleaf.NewTextColumn(&o.Note).Label("Ghi chú").Limit(40),
			tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng"),
			tinoleaf.NewDateColumn(&o.PlacedAt).Label("Lúc đặt"),
		}
	}).
		Title("Đơn chờ xác nhận").
		Span(schema.WidgetSpanFull).
		Query(func(q *model.Builder[models.Order], _ *models.User) *model.Builder[models.Order] {
			return q.WhereEq("status", models.OrderStatusNew)
		})
}

// docs:end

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

// docs:start chart-widget

// RevenueChart is the daily paid-revenue bar chart grouped in the panel's time zone.
func RevenueChart(orders orderResource) *tinoleaf.ChartWidget[models.User] {
	return tinoleaf.NewChartWidget[models.User]("revenue-chart", "Doanh thu theo ngày").
		Subtitle("Đơn đã thanh toán theo múi giờ cửa hàng").
		Bar().
		Span(schema.WidgetSpanFull).
		Money("VND").
		YAxis(true).
		HighlightLast(true).
		Every(2).
		Ranges(
			tinoleaf.ChartRange{Key: "7d", Label: "7 ngày"},
			tinoleaf.ChartRange{Key: "14d", Label: "14 ngày"},
			tinoleaf.ChartRange{Key: "30d", Label: "30 ngày"},
		).
		DefaultRange("14d").
		CanView(orders.CanViewAny).
		Load(dailyRevenue(orders))
}

func dailyRevenue(orders orderResource) func(widgetContext) (tinoleaf.ChartData, error) {
	return func(ctx widgetContext) (tinoleaf.ChartData, error) {
		days := 14
		switch ctx.Range {
		case "7d":
			days = 7
		case "30d":
			days = 30
		}

		now := date.Now(ctx).In(ctx.Timezone)
		todayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, ctx.Timezone)
		start := todayStart.AddDate(0, 0, -(days - 1))
		end := todayStart.AddDate(0, 0, 1)
		prevStart := start.AddDate(0, 0, -days)

		labels := make([]string, days)
		indexByDate := make(map[string]int, days)
		for i := range days {
			day := start.AddDate(0, 0, i)
			labels[i] = day.Format("02/01")
			indexByDate[day.Format("2006-01-02")] = i
		}

		paidOrders, err := orders.Query(ctx, ctx.User).
			Where("status", "=", models.OrderStatusPaid).
			Where("placed_at", ">=", start).
			Where("placed_at", "<", end).
			Get(ctx)
		if err != nil {
			return tinoleaf.ChartData{}, err
		}

		totals := make([]float64, days)
		var total int64
		for _, item := range paidOrders {
			key := item.PlacedAt.In(ctx.Timezone).Format("2006-01-02")
			if idx, ok := indexByDate[key]; ok {
				totals[idx] += float64(item.Total)
				total += item.Total
			}
		}

		previous, err := orders.Query(ctx, ctx.User).
			Where("status", "=", models.OrderStatusPaid).
			Where("placed_at", ">=", prevStart).
			Where("placed_at", "<", start).
			Sum[int64](ctx, "total")
		if err != nil {
			return tinoleaf.ChartData{}, err
		}

		data := tinoleaf.NewChartData(labels).
			Summary(formatVND(total)).
			Series(tinoleaf.NewChartSeries("Doanh thu", totals).Color(schema.ColorSuccess))
		if delta, tone, ok := formatDelta(total, previous); ok {
			data = data.Delta(delta).DeltaTone(tone)
		}
		return data, nil
	}
}

// docs:end

func formatVND(amount int64) string {
	negative := amount < 0
	var digits string
	if negative {
		digits = strconv.FormatUint(uint64(-amount), 10)
	} else {
		digits = strconv.FormatInt(amount, 10)
	}
	var b strings.Builder
	if negative {
		b.WriteByte('-')
	}
	for i := range len(digits) {
		if i > 0 && (len(digits)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteByte(digits[i])
	}
	b.WriteString(" đ")
	return b.String()
}

func formatDelta(now, before int64) (string, schema.Color, bool) {
	if before <= 0 {
		return "", "", false
	}
	percent := float64(now-before) / float64(before) * 100
	rounded := math.Round(percent*10) / 10
	if rounded == 0 {
		rounded = 0
	}
	sign := ""
	if rounded > 0 {
		sign = "+"
	}
	label := strings.ReplaceAll(fmt.Sprintf("%s%.1f%%", sign, rounded), ".", ",")
	tone := schema.ColorNeutral
	if rounded > 0 {
		tone = schema.ColorSuccess
	} else if rounded < 0 {
		tone = schema.ColorDanger
	}
	return label, tone, true
}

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
