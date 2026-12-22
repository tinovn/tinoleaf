package feature_test

import (
	"slices"
	"testing"
	"time"

	json "encoding/json/v2"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	shopadmin "github.com/tinovn/tinoleaf/go/examples/shop/admin"
	"github.com/tinovn/tinoleaf/go/examples/shop/admin/resources"
	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

// The dashboard numbers: this month against the same days of last month, in the panel's time zone
// (Asia/Ho_Chi_Minh).

var vietnam = func() *time.Location {
	zone, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		panic(err)
	}
	return zone
}()

// vn is a time on the panel's clock in 2026.
func vn(month time.Month, day, hour, minute int) time.Time {
	return time.Date(2026, month, day, hour, minute, 0, 0, vietnam)
}

func order(t *testing.T, c *laraveltest.Client, code string, total int64, status models.OrderStatus, placedAt time.Time) {
	t.Helper()
	if err := model.Create(c.Context(), &models.Order{Code: code, ItemsCount: 1, Total: total, Status: status, PlacedAt: placedAt}); err != nil {
		t.Fatal(err)
	}
}

type stat struct {
	Label         string `json:"label"`
	Value         float64
	Description   string
	PreviousValue string    `json:"previous_value"`
	Sparkline     []float64 `json:"sparkline"`
	Badge         struct{ Label, Color string }
}

func TestTheNumbersCompareThisMonthWithTheLast(t *testing.T) {
	c := tests.New(t)
	c.TravelTo(vn(12, 15, 10, 0))
	// Default dashboard period is 30d: [Nov 16, Dec 16), previous 30d: [Oct 17, Nov 16).
	// 00:30 on 1 December in Vietnam is still November in UTC: it counts for the current window.
	order(t, c, "1001", 200_000, models.OrderStatusNew, vn(12, 1, 0, 30))
	order(t, c, "1002", 500_000, models.OrderStatusPaid, vn(12, 3, 10, 0))
	order(t, c, "1003", 300_000, models.OrderStatusCancel, vn(12, 5, 9, 0))
	// Previous 30d window [Oct 17, Nov 16).
	order(t, c, "1004", 350_000, models.OrderStatusPaid, vn(11, 10, 15, 0))
	order(t, c, "1005", 100_000, models.OrderStatusRefund, vn(11, 1, 0, 10))
	// Older than previous 30d: must be ignored.
	order(t, c, "1006", 900_000, models.OrderStatusPaid, vn(10, 10, 9, 0))
	cakes := category(t, c, "Bánh kem", "banh-kem")
	for sku, stock := range map[string]int32{"BK-1": 3, "BK-2": 0, "BK-3": 10} {
		product(t, c, cakes, sku, sku, 100_000, stock)
	}

	boss := admin(c)
	res := c.ActingAs(&boss).GetJSON("/admin/_widgets/so-lieu").AssertOK()
	assertSchema(t, "StatsData", res)
	var body struct{ Stats []stat }
	if err := json.Unmarshal([]byte(res.Body), &body, json.RejectUnknownMembers(false), json.MatchCaseInsensitiveNames(true)); err != nil {
		t.Fatal(err)
	}
	stats := map[string]stat{}
	for _, s := range body.Stats {
		stats[s.Label] = s
	}
	check := func(label string, value float64, badge, color, description, prev string) {
		t.Helper()
		s := stats[label]
		if s.Value != value || s.Badge.Label != badge || (color != "" && s.Badge.Color != color) || (description != "" && s.Description != description) || (prev != "" && s.PreviousValue != prev) {
			t.Errorf("%s = %+v, want %v, %q %q, %q, prev %q", label, s, value, badge, color, description, prev)
		}
	}
	// Cancelled and refunded orders bring no revenue: 200 000 + 500 000 against 350 000.
	check("Doanh thu", 700_000, "+100,0%", "success", "", "350.000 đ")
	check("Đơn hàng", 3, "+50,0%", "", "1 chờ xử lý", "2")
	check("Giá trị đơn trung bình", 350_000, "0,0%", "neutral", "", "350.000 đ")
	check("Sắp hết hàng", 2, "Cần nhập", "", "1 hết hẳn", "")
	if len(stats["Doanh thu"].Sparkline) != 30 {
		t.Fatalf("revenue sparkline len = %d, want 30", len(stats["Doanh thu"].Sparkline))
	}
	if len(stats["Đơn hàng"].Sparkline) != 0 {
		t.Fatalf("orders sparkline = %v, want omitted", stats["Đơn hàng"].Sparkline)
	}
	if !slices.Equal(stats["Giá trị đơn trung bình"].Sparkline, []float64{200_000, 500_000}) {
		t.Fatalf("avg sparkline = %v, want [200000 500000]", stats["Giá trị đơn trung bình"].Sparkline)
	}

	// Today (1 day) omits sparkline; quarter (> 60 days) downsamples to <= 60 points.
	today := c.ActingAs(&boss).GetJSON("/admin/_widgets/so-lieu?period=today&compare=0").AssertOK()
	assertSchema(t, "StatsData", today)
	var todayBody struct{ Stats []stat }
	if err := json.Unmarshal([]byte(today.Body), &todayBody, json.RejectUnknownMembers(false), json.MatchCaseInsensitiveNames(true)); err != nil {
		t.Fatal(err)
	}
	if len(todayBody.Stats[0].Sparkline) != 0 || len(todayBody.Stats[1].Sparkline) != 0 || len(todayBody.Stats[2].Sparkline) != 0 {
		t.Fatalf("today sparklines = (%v, %v, %v), want empty", todayBody.Stats[0].Sparkline, todayBody.Stats[1].Sparkline, todayBody.Stats[2].Sparkline)
	}
	quarter := c.ActingAs(&boss).GetJSON("/admin/_widgets/so-lieu?period=quarter&compare=0").AssertOK()
	assertSchema(t, "StatsData", quarter)
	var quarterBody struct{ Stats []stat }
	if err := json.Unmarshal([]byte(quarter.Body), &quarterBody, json.RejectUnknownMembers(false), json.MatchCaseInsensitiveNames(true)); err != nil {
		t.Fatal(err)
	}
	if n := len(quarterBody.Stats[0].Sparkline); n < 2 || n > 60 {
		t.Fatalf("quarter sparkline len = %d, want 2..=60", n)
	}
	if len(quarterBody.Stats[1].Sparkline) != 0 {
		t.Fatalf("quarter orders sparkline = %v, want empty", quarterBody.Stats[1].Sparkline)
	}
	if !slices.Equal(quarterBody.Stats[2].Sparkline, []float64{900_000, 350_000, 200_000, 500_000}) {
		t.Fatalf("quarter avg sparkline = %v, want [900000 350000 200000 500000]", quarterBody.Stats[2].Sparkline)
	}

	// Switching compare=0 omits previous_value and trend badge; period=7d narrows to [Dec 9, Dec 16).
	seven := c.ActingAs(&boss).GetJSON("/admin/_widgets/so-lieu?period=7d&compare=0").AssertOK()
	assertSchema(t, "StatsData", seven)
	var sevenBody struct{ Stats []stat }
	if err := json.Unmarshal([]byte(seven.Body), &sevenBody, json.RejectUnknownMembers(false), json.MatchCaseInsensitiveNames(true)); err != nil {
		t.Fatal(err)
	}
	if sevenBody.Stats[0].Value != 0 || sevenBody.Stats[0].PreviousValue != "" || sevenBody.Stats[0].Badge.Label != "" {
		t.Errorf("7d compare=0 revenue = %+v", sevenBody.Stats[0])
	}

	c.ActingAs(&boss).GetJSON("/admin/_widgets/so-lieu?period=999d").AssertStatus(422)
}

func TestTheLatestOrdersComeFirst(t *testing.T) {
	c := tests.New(t)
	c.TravelTo(vn(12, 15, 10, 0))
	for day, code := range []string{"1001", "1002", "1003", "1004", "1005", "1006"} {
		order(t, c, code, 100_000, models.OrderStatusPaid, vn(12, day+1, 9, 0))
	}
	boss := admin(c)
	res := c.ActingAs(&boss).GetJSON("/admin/_widgets/don-moi").AssertOK()
	assertSchema(t, "TableWidgetData", res)
	var body struct {
		Data []struct {
			Code string `json:"code"`
		} `json:"data"`
	}
	if err := json.Unmarshal([]byte(res.Body), &body, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	var codes []string
	for _, row := range body.Data {
		codes = append(codes, row.Code)
	}
	if want := []string{"1006", "1005", "1004", "1003", "1002"}; !slices.Equal(codes, want) {
		t.Errorf("latest orders %v, want %v", codes, want)
	}
}

func TestTheMenuCountsWaitingOrders(t *testing.T) {
	c := tests.New(t)
	order(t, c, "1001", 100_000, models.OrderStatusNew, vn(12, 1, 9, 0))
	order(t, c, "1002", 100_000, models.OrderStatusNew, vn(12, 2, 9, 0))
	order(t, c, "1003", 100_000, models.OrderStatusPaid, vn(12, 3, 9, 0))
	boss := admin(c)
	res := c.ActingAs(&boss).GetJSON("/admin/_schema?page=").AssertOK()
	assertSchema(t, "Page", res)
	var page struct {
		Navigation []struct {
			Label string `json:"label"`
			Items []struct {
				Page  string `json:"page"`
				Badge *int   `json:"badge"`
			} `json:"items"`
		} `json:"navigation"`
	}
	if err := json.Unmarshal([]byte(res.Body), &page, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	var groups []string
	for _, g := range page.Navigation {
		groups = append(groups, g.Label)
		if g.Label != "Bán hàng" {
			continue
		}
		if g.Items[0].Page != "orders" || g.Items[0].Badge == nil || *g.Items[0].Badge != 2 {
			t.Errorf("orders menu item %+v, want a badge of 2", g.Items[0])
		}
		if g.Items[1].Page != "customers" || g.Items[1].Badge != nil {
			t.Errorf("customers menu item %+v, want no badge", g.Items[1])
		}
	}
	if !slices.Equal(groups, []string{"", "Bán hàng", "Hàng hoá", ""}) {
		t.Errorf("menu groups %v, want [\"\" \"Bán hàng\" \"Hàng hoá\" \"\"]", groups)
	}
	last := page.Navigation[len(page.Navigation)-1]
	if len(last.Items) != 1 || last.Items[0].Page != "cai-dat" {
		t.Errorf("trailing cluster nav group = %+v, want single item cai-dat", last.Items)
	}
}

func TestTheRevenueChartBucketsPaidOrdersInVietnamTimezone(t *testing.T) {
	c := tests.New(t)
	c.TravelTo(vn(12, 15, 10, 0))

	// Boundary orders around local midnight (Asia/Ho_Chi_Minh = UTC+7):
	// 23:30 on 8 Dec is before the 7d window [09/12 00:00, 16/12 00:00), but inside 14d (and previous 7d window).
	order(t, c, "2001", 400_000, models.OrderStatusPaid, vn(12, 8, 23, 30))
	// 00:30 on 9 Dec is 17:30 UTC on 8 Dec, yet belongs to 09/12 in Vietnam time.
	order(t, c, "2002", 250_000, models.OrderStatusPaid, vn(12, 9, 0, 30))
	// 23:30 on 14 Dec stays on 14/12.
	order(t, c, "2003", 600_000, models.OrderStatusPaid, vn(12, 14, 23, 30))
	// 00:30 on 15 Dec is 17:30 UTC on 14 Dec, yet belongs to 15/12 in Vietnam time.
	order(t, c, "2004", 350_000, models.OrderStatusPaid, vn(12, 15, 0, 30))
	// Unpaid / non-paid orders must never be counted in daily revenue.
	order(t, c, "2005", 999_000, models.OrderStatusNew, vn(12, 15, 1, 0))
	order(t, c, "2006", 888_000, models.OrderStatusShip, vn(12, 15, 2, 0))
	order(t, c, "2007", 777_000, models.OrderStatusCancel, vn(12, 14, 10, 0))
	order(t, c, "2008", 666_000, models.OrderStatusRefund, vn(12, 14, 11, 0))

	boss := admin(c)

	type chartPayload struct {
		Labels []string `json:"labels"`
		Series []struct {
			Name   string    `json:"name"`
			Values []float64 `json:"values"`
		} `json:"series"`
		Summary string `json:"summary"`
		Delta   string `json:"delta"`
	}

	// 7d page period: [09/12, 15/12] -> 7 labels, total = 250k + 600k + 350k = 1.200.000 đ, prev 7d = 400k -> +200,0%.
	res7d := c.ActingAs(&boss).GetJSON("/admin/_widgets/revenue-chart?period=7d").AssertOK()
	assertSchema(t, "ChartWidgetData", res7d)
	var data7d chartPayload
	if err := json.Unmarshal([]byte(res7d.Body), &data7d, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	wantLabels7d := []string{"09/12", "10/12", "11/12", "12/12", "13/12", "14/12", "15/12"}
	if !slices.Equal(data7d.Labels, wantLabels7d) {
		t.Fatalf("7d labels = %v, want %v", data7d.Labels, wantLabels7d)
	}
	if len(data7d.Series) != 1 || data7d.Series[0].Name != "Doanh thu" {
		t.Fatalf("7d series = %+v", data7d.Series)
	}
	wantVals7d := []float64{250_000, 0, 0, 0, 0, 600_000, 350_000}
	if !slices.Equal(data7d.Series[0].Values, wantVals7d) {
		t.Fatalf("7d values = %v, want %v", data7d.Series[0].Values, wantVals7d)
	}
	if data7d.Summary != "1.200.000 đ" || data7d.Delta != "+200,0%" {
		t.Fatalf("7d summary=%q delta=%q", data7d.Summary, data7d.Delta)
	}

	// compare=0 omits delta.
	res7dNoCmp := c.ActingAs(&boss).GetJSON("/admin/_widgets/revenue-chart?period=7d&compare=0").AssertOK()
	assertSchema(t, "ChartWidgetData", res7dNoCmp)
	var data7dNoCmp chartPayload
	if err := json.Unmarshal([]byte(res7dNoCmp.Body), &data7dNoCmp, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if data7dNoCmp.Summary != "1.200.000 đ" || data7dNoCmp.Delta != "" {
		t.Fatalf("7d compare=0 summary=%q delta=%q", data7dNoCmp.Summary, data7dNoCmp.Delta)
	}

	// Default dashboard period (30d) includes 08/12 (400k) as well -> total = 1.600.000 đ.
	res30d := c.ActingAs(&boss).GetJSON("/admin/_widgets/revenue-chart").AssertOK()
	assertSchema(t, "ChartWidgetData", res30d)
	var data30d chartPayload
	if err := json.Unmarshal([]byte(res30d.Body), &data30d, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if len(data30d.Labels) != 30 || data30d.Labels[0] != "16/11" || data30d.Labels[29] != "15/12" {
		t.Fatalf("30d labels = %v", data30d.Labels)
	}
	at := func(label string) float64 {
		idx := slices.Index(data30d.Labels, label)
		if idx < 0 {
			t.Fatalf("missing label %s", label)
		}
		return data30d.Series[0].Values[idx]
	}
	if at("08/12") != 400_000 || at("09/12") != 250_000 || at("14/12") != 600_000 || at("15/12") != 350_000 {
		t.Fatalf("30d buckets = %v", data30d.Series[0].Values)
	}
	if data30d.Summary != "1.600.000 đ" {
		t.Fatalf("30d summary = %q, want 1.600.000 đ", data30d.Summary)
	}

	// Direct call without page period falls back to 14 daily labels.
	chart := shopadmin.RevenueChart(resources.Orders())
	ctx := tinoleaf.WidgetContext[models.User]{Context: c.Context(), User: &boss, Timezone: vietnam}
	data14d, err := chart.Data(ctx, "")
	if err != nil {
		t.Fatalf("Data 14d: %v", err)
	}
	if len(data14d.Labels) != 14 || data14d.Labels[0] != "02/12" || data14d.Labels[13] != "15/12" {
		t.Fatalf("14d labels = %v", data14d.Labels)
	}
	if data14d.Summary != "1.600.000 đ" {
		t.Fatalf("14d summary = %q, want 1.600.000 đ", data14d.Summary)
	}

	// Donut widget groups orders by status in the active period.
	donutRes := c.ActingAs(&boss).GetJSON("/admin/_widgets/orders-by-status?period=7d").AssertOK()
	assertSchema(t, "ChartWidgetData", donutRes)
	var donutData chartPayload
	if err := json.Unmarshal([]byte(donutRes.Body), &donutData, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	wantStatusLabels := []string{"Đã thanh toán", "Đang giao", "Chờ xử lý", "Đã huỷ", "Hoàn tiền"}
	wantStatusVals := []float64{3, 1, 1, 1, 1}
	if !slices.Equal(donutData.Labels, wantStatusLabels) || len(donutData.Series) != 1 || !slices.Equal(donutData.Series[0].Values, wantStatusVals) || donutData.Summary != "7" {
		t.Fatalf("donut 7d = %+v", donutData)
	}

	// Dashboard schema layout: stats, revenue-chart (main) + orders-by-status (side), don-moi, don-cho-xac-nhan.
	res := c.ActingAs(&boss).GetJSON("/admin/_schema?page=").AssertOK()
	assertSchema(t, "Page", res)
	var page struct {
		Widgets []struct {
			Type         string `json:"type"`
			ID           string `json:"id"`
			Variant      string `json:"variant"`
			Span         string `json:"span"`
			TableView    bool   `json:"table_view"`
			CSVDownload  bool   `json:"csv_download"`
			Ranges       []any  `json:"ranges"`
			DefaultRange string `json:"default_range"`
		} `json:"widgets"`
	}
	if err := json.Unmarshal([]byte(res.Body), &page, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if len(page.Widgets) != 5 ||
		page.Widgets[0].ID != "so-lieu" || page.Widgets[0].Span != "full" ||
		page.Widgets[1].ID != "revenue-chart" || page.Widgets[1].Type != "chart" || page.Widgets[1].Span != "main" ||
		!page.Widgets[1].TableView || !page.Widgets[1].CSVDownload ||
		len(page.Widgets[1].Ranges) != 0 || page.Widgets[1].DefaultRange != "" ||
		page.Widgets[2].ID != "orders-by-status" || page.Widgets[2].Type != "chart" || page.Widgets[2].Variant != "donut" || page.Widgets[2].Span != "side" ||
		!page.Widgets[2].TableView || !page.Widgets[2].CSVDownload ||
		page.Widgets[3].ID != "don-moi" || page.Widgets[3].Span != "full" ||
		page.Widgets[4].ID != "don-cho-xac-nhan" || page.Widgets[4].Span != "full" {
		t.Fatalf("dashboard widgets = %+v", page.Widgets)
	}
}
