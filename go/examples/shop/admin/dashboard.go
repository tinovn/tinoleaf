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

// Numbers is revenue, orders and average order value for the selected period (with optional
// previous-period comparison), plus products running out. Counts go through each resource's Query(user).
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
		Stat(tinoleaf.StatMoney("Doanh thu", revenue(orders)).Icon(schema.IconCoins).Color(schema.ColorSuccess)).
		Stat(tinoleaf.StatNumber("Đơn hàng", orderCount(orders)).Icon(schema.IconClipboard).Color(schema.ColorInfo)).
		Stat(tinoleaf.StatMoney("Giá trị đơn trung bình", averageOrderValue(orders)).Icon(schema.IconCard).Color(schema.ColorNeutral)).
		Stat(tinoleaf.StatNumber("Sắp hết hàng", runningOut(products)).Icon(schema.IconCube).Color(schema.ColorWarning))
}

// LatestOrders is the five newest orders within the selected period.
func LatestOrders(orders orderResource) *tinoleaf.TableWidget[models.Order, models.User] {
	return tinoleaf.NewTableWidget("don-moi", orders, 5, func(o *models.Order) []tinoleaf.Column {
		return []tinoleaf.Column{
			tinoleaf.NewTextColumn(&o.Code).Label("Đơn").Mono(),
			tinoleaf.NewTextColumn(&o.CustomerID).Label("Khách").Relationship(func(c *models.Customer) *string { return &c.Name }),
			tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng"),
			resources.StatusBadge(o),
			tinoleaf.NewDateColumn(&o.PlacedAt).Label("Lúc đặt"),
		}
	}).
		Title("Đơn mới nhất").
		Span(schema.WidgetSpanFull).
		QueryWithContext(func(q *model.Builder[models.Order], ctx widgetContext) *model.Builder[models.Order] {
			if ctx.Period != nil {
				return q.Where("placed_at", ">=", ctx.Period.Start).Where("placed_at", "<", ctx.Period.End)
			}
			return q
		})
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
		Title("Đơn chờ xử lý").
		Span(schema.WidgetSpanFull).
		Query(func(q *model.Builder[models.Order], _ *models.User) *model.Builder[models.Order] {
			return q.WhereEq("status", models.OrderStatusNew)
		})
}

// docs:end

func revenue(orders orderResource) func(widgetContext) (tinoleaf.StatValue, error) {
	return func(ctx widgetContext) (tinoleaf.StatValue, error) {
		current, previous := activeWindows(ctx)
		rows, err := orders.Query(ctx, ctx.User).
			Where("placed_at", ">=", current.from).Where("placed_at", "<", current.to).
			WhereIn("status", []models.OrderStatus{models.OrderStatusNew, models.OrderStatusShip, models.OrderStatusPaid}).
			Get(ctx)
		if err != nil {
			return tinoleaf.StatValue{}, err
		}
		var now int64
		points := make([]timedValue, len(rows))
		for i, item := range rows {
			now += item.Total
			points[i] = timedValue{at: item.PlacedAt, value: item.Total}
		}
		val := tinoleaf.Value(now).Sparkline(bucketSparkline(current, ctx.Timezone, points))
		if previous != nil {
			before, err := orders.Query(ctx, ctx.User).
				Where("placed_at", ">=", previous.from).Where("placed_at", "<", previous.to).
				WhereIn("status", []models.OrderStatus{models.OrderStatusNew, models.OrderStatusShip, models.OrderStatusPaid}).
				Sum[int64](ctx, "total")
			if err != nil {
				return tinoleaf.StatValue{}, err
			}
			val = val.ComparePrevious(float64(now), float64(before))
		}
		return val, nil
	}
}

func orderCount(orders orderResource) func(widgetContext) (tinoleaf.StatValue, error) {
	return func(ctx widgetContext) (tinoleaf.StatValue, error) {
		current, previous := activeWindows(ctx)
		count := func(p period) (int, error) {
			return orders.Query(ctx, ctx.User).Where("placed_at", ">=", p.from).Where("placed_at", "<", p.to).Count(ctx)
		}
		now, err := count(current)
		if err != nil {
			return tinoleaf.StatValue{}, err
		}
		waiting, err := orders.Query(ctx, ctx.User).
			Where("placed_at", ">=", current.from).Where("placed_at", "<", current.to).
			Where("status", "=", models.OrderStatusNew).
			Count(ctx)
		if err != nil {
			return tinoleaf.StatValue{}, err
		}
		val := tinoleaf.Value(now).Description(fmt.Sprintf("%d chờ xử lý", waiting))
		if previous != nil {
			before, err := count(*previous)
			if err != nil {
				return tinoleaf.StatValue{}, err
			}
			val = val.ComparePrevious(float64(now), float64(before))
		}
		return val, nil
	}
}

func averageOrderValue(orders orderResource) func(widgetContext) (tinoleaf.StatValue, error) {
	return func(ctx widgetContext) (tinoleaf.StatValue, error) {
		current, previous := activeWindows(ctx)
		rows, err := orders.Query(ctx, ctx.User).
			Where("placed_at", ">=", current.from).Where("placed_at", "<", current.to).
			WhereIn("status", []models.OrderStatus{models.OrderStatusNew, models.OrderStatusShip, models.OrderStatusPaid}).
			Get(ctx)
		if err != nil {
			return tinoleaf.StatValue{}, err
		}
		var sum int64
		points := make([]timedValue, len(rows))
		for i, item := range rows {
			sum += item.Total
			points[i] = timedValue{at: item.PlacedAt, value: item.Total}
		}
		var now int64
		if len(rows) > 0 {
			now = sum / int64(len(rows))
		}
		val := tinoleaf.Value(now).Sparkline(bucketAverageSparkline(current, ctx.Timezone, points))
		if previous != nil {
			q := orders.Query(ctx, ctx.User).
				Where("placed_at", ">=", previous.from).Where("placed_at", "<", previous.to).
				WhereIn("status", []models.OrderStatus{models.OrderStatusNew, models.OrderStatusShip, models.OrderStatusPaid})
			n, err := q.Count(ctx)
			if err != nil {
				return tinoleaf.StatValue{}, err
			}
			var before int64
			if n > 0 {
				prevSum, err := orders.Query(ctx, ctx.User).
					Where("placed_at", ">=", previous.from).Where("placed_at", "<", previous.to).
					WhereIn("status", []models.OrderStatus{models.OrderStatusNew, models.OrderStatusShip, models.OrderStatusPaid}).
					Sum[int64](ctx, "total")
				if err != nil {
					return tinoleaf.StatValue{}, err
				}
				before = prevSum / int64(n)
			}
			val = val.ComparePrevious(float64(now), float64(before))
		}
		return val, nil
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

// RevenueChart is the daily paid-revenue bar chart grouped in the panel's time zone for the selected page period.
func RevenueChart(orders orderResource) *tinoleaf.ChartWidget[models.User] {
	return tinoleaf.NewChartWidget[models.User]("revenue-chart", "Doanh thu theo ngày").
		Subtitle("Đơn đã thanh toán theo múi giờ cửa hàng").
		Bar().
		Span(schema.WidgetSpanMain).
		Money("VND").
		YAxis(true).
		HighlightLast(true).
		Every(2).
		TableView(true).
		CSVDownload(true).
		CanView(orders.CanViewAny).
		Load(dailyRevenue(orders))
}

// OrdersByStatus is the order-status donut chart for the active dashboard period with table view and CSV download.
func OrdersByStatus(orders orderResource) *tinoleaf.ChartWidget[models.User] {
	return tinoleaf.NewChartWidget[models.User]("orders-by-status", "Tỷ trọng đơn theo trạng thái").
		Donut().
		Span(schema.WidgetSpanSide).
		Number().
		TableView(true).
		CSVDownload(true).
		CanView(orders.CanViewAny).
		Load(statusBreakdown(orders))
}

func statusBreakdown(orders orderResource) func(widgetContext) (tinoleaf.ChartData, error) {
	return func(ctx widgetContext) (tinoleaf.ChartData, error) {
		current, _ := activeWindows(ctx)
		rows, err := orders.Query(ctx, ctx.User).
			Where("placed_at", ">=", current.from).Where("placed_at", "<", current.to).
			Get(ctx)
		if err != nil {
			return tinoleaf.ChartData{}, err
		}
		orderStatuses := []struct {
			status models.OrderStatus
			label  string
		}{
			{models.OrderStatusPaid, "Đã thanh toán"},
			{models.OrderStatusShip, "Đang giao"},
			{models.OrderStatusNew, "Chờ xử lý"},
			{models.OrderStatusCancel, "Đã huỷ"},
			{models.OrderStatusRefund, "Hoàn tiền"},
		}
		counts := make([]float64, len(orderStatuses))
		var total int64
		for _, item := range rows {
			for idx, entry := range orderStatuses {
				if entry.status == item.Status {
					counts[idx]++
					total++
					break
				}
			}
		}
		labels := make([]string, len(orderStatuses))
		for idx, entry := range orderStatuses {
			labels[idx] = entry.label
		}
		return tinoleaf.NewChartData(labels).
			Summary(formatGrouped(total)).
			Series(tinoleaf.NewChartSeries("Số đơn", counts)), nil
	}
}

func dailyRevenue(orders orderResource) func(widgetContext) (tinoleaf.ChartData, error) {
	return func(ctx widgetContext) (tinoleaf.ChartData, error) {
		var (
			start    time.Time
			end      time.Time
			days     int
			previous *period
		)

		if ctx.Period != nil {
			start = ctx.Period.Start.In(ctx.Timezone)
			end = ctx.Period.End.In(ctx.Timezone)
			days = ctx.Period.Days
			if ctx.Period.PrevStart != nil && ctx.Period.PrevEnd != nil {
				previous = &period{from: *ctx.Period.PrevStart, to: *ctx.Period.PrevEnd}
			}
		} else {
			days = 14
			now := date.Now(ctx).In(ctx.Timezone)
			todayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, ctx.Timezone)
			start = todayStart.AddDate(0, 0, -(days - 1))
			end = todayStart.AddDate(0, 0, 1)
			prevStart := start.AddDate(0, 0, -days)
			previous = &period{from: prevStart, to: start}
		}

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

		data := tinoleaf.NewChartData(labels).
			Summary(formatVND(total)).
			Series(tinoleaf.NewChartSeries("Doanh thu", totals).Color(schema.ColorSuccess))

		if previous != nil {
			prevSum, err := orders.Query(ctx, ctx.User).
				Where("status", "=", models.OrderStatusPaid).
				Where("placed_at", ">=", previous.from).
				Where("placed_at", "<", previous.to).
				Sum[int64](ctx, "total")
			if err != nil {
				return tinoleaf.ChartData{}, err
			}
			if delta, tone, ok := formatDelta(total, prevSum); ok {
				data = data.Delta(delta).DeltaTone(tone)
			}
		}
		return data, nil
	}
}

// docs:end

func formatGrouped(amount int64) string {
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
	return b.String()
}

func formatVND(amount int64) string {
	return formatGrouped(amount) + " đ"
}

type timedValue struct {
	at    time.Time
	value int64
}

func bucketSparkline(window period, zone *time.Location, items []timedValue) []float64 {
	startLocal := window.from.In(zone)
	endLocal := window.to.In(zone)
	endDate := endLocal.Format("2006-01-02")
	indexByDate := map[string]int{}
	cursor := time.Date(startLocal.Year(), startLocal.Month(), startLocal.Day(), 0, 0, 0, 0, zone)
	days := 0
	for cursor.Format("2006-01-02") < endDate && days < 732 {
		indexByDate[cursor.Format("2006-01-02")] = days
		days++
		cursor = cursor.AddDate(0, 0, 1)
	}
	if days < 2 {
		return nil
	}
	bucketSize := (days + 59) / 60
	if bucketSize < 1 {
		bucketSize = 1
	}
	bucketCount := (days + bucketSize - 1) / bucketSize
	buckets := make([]float64, bucketCount)
	for _, item := range items {
		key := item.at.In(zone).Format("2006-01-02")
		if dayIdx, ok := indexByDate[key]; ok {
			buckets[dayIdx/bucketSize] += float64(item.value)
		}
	}
	return buckets
}

func bucketAverageSparkline(window period, zone *time.Location, items []timedValue) []float64 {
	startLocal := window.from.In(zone)
	endLocal := window.to.In(zone)
	endDate := endLocal.Format("2006-01-02")
	indexByDate := map[string]int{}
	cursor := time.Date(startLocal.Year(), startLocal.Month(), startLocal.Day(), 0, 0, 0, 0, zone)
	days := 0
	for cursor.Format("2006-01-02") < endDate && days < 732 {
		indexByDate[cursor.Format("2006-01-02")] = days
		days++
		cursor = cursor.AddDate(0, 0, 1)
	}
	if days < 2 {
		return nil
	}
	bucketSize := (days + 59) / 60
	if bucketSize < 1 {
		bucketSize = 1
	}
	bucketCount := (days + bucketSize - 1) / bucketSize
	sums := make([]int64, bucketCount)
	counts := make([]int64, bucketCount)
	for _, item := range items {
		key := item.at.In(zone).Format("2006-01-02")
		if dayIdx, ok := indexByDate[key]; ok {
			bucket := dayIdx / bucketSize
			sums[bucket] += item.value
			counts[bucket]++
		}
	}
	points := make([]float64, 0, bucketCount)
	for i := range bucketCount {
		if counts[i] > 0 {
			points = append(points, float64(sums[i]/counts[i]))
		}
	}
	return points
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

func activeWindows(ctx widgetContext) (period, *period) {
	if p := tinoleaf.PeriodFromContext(ctx); p != nil {
		var prev *period
		if p.PrevStart != nil && p.PrevEnd != nil {
			prev = &period{from: *p.PrevStart, to: *p.PrevEnd}
		}
		return period{from: p.Start, to: p.End}, prev
	}
	if ctx.Period != nil {
		var prev *period
		if ctx.Period.PrevStart != nil && ctx.Period.PrevEnd != nil {
			prev = &period{from: *ctx.Period.PrevStart, to: *ctx.Period.PrevEnd}
		}
		return period{from: ctx.Period.Start, to: ctx.Period.End}, prev
	}
	this, last := months(date.Now(ctx), ctx.Timezone)
	return this, &last
}

// months is this month [start of this month, start of next month) and the same days of last month [start
// of last month, this moment a month ago), in the panel's time zone.
func months(now time.Time, zone *time.Location) (this, last period) {
	now = now.In(zone)
	start := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, zone)
	previous := start.AddDate(0, -1, 0)
	day := min(now.Day(), previous.AddDate(0, 1, -1).Day())
	aMonthAgo := time.Date(previous.Year(), previous.Month(), day, now.Hour(), now.Minute(), now.Second(), now.Nanosecond(), zone)
	return period{start, start.AddDate(0, 1, 0)}, period{previous, aMonthAgo}
}
