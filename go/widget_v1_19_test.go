package tinoleaf_test

import (
	json "encoding/json/v2"
	"math"
	"testing"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func v119Widgets(_ *tinoleaf.Resource[Product, User]) []tinoleaf.Widget[User] {
	return []tinoleaf.Widget[User]{
		tinoleaf.NewChartWidget[User]("legacy-bar", "Doanh thu cũ").
			Bar().
			Money("VND").
			Load(func(_ tinoleaf.WidgetContext[User]) (tinoleaf.ChartData, error) {
				return tinoleaf.NewChartData([]string{"01/12", "02/12"}).
					Series(tinoleaf.NewChartSeries("Doanh thu", []float64{100_000, 200_000})), nil
			}),
		tinoleaf.NewChartWidget[User]("orders-by-status", "Tỷ trọng đơn theo trạng thái").
			Donut().
			Span(tinoschema.WidgetSpanSide).
			Number().
			TableView(true).
			CSVDownload(true).
			Load(func(_ tinoleaf.WidgetContext[User]) (tinoleaf.ChartData, error) {
				return tinoleaf.NewChartData([]string{"Đã thanh toán", "Đang giao", "Chờ xử lý"}).
					Summary("120").
					Series(tinoleaf.NewChartSeries("Số đơn", []float64{80, 25, 15})), nil
			}),
		tinoleaf.NewChartWidget[User]("donut-two-series", "Donut hai chuỗi").
			Donut().
			Load(func(_ tinoleaf.WidgetContext[User]) (tinoleaf.ChartData, error) {
				return tinoleaf.NewChartData([]string{"A", "B"}).
					Series(
						tinoleaf.NewChartSeries("S1", []float64{10, 20}),
						tinoleaf.NewChartSeries("S2", []float64{5, 15}),
					), nil
			}),
		tinoleaf.NewChartWidget[User]("donut-negative", "Donut số âm").
			Donut().
			Load(func(_ tinoleaf.WidgetContext[User]) (tinoleaf.ChartData, error) {
				return tinoleaf.NewChartData([]string{"A", "B"}).
					Series(tinoleaf.NewChartSeries("S1", []float64{10, -1})), nil
			}),
		tinoleaf.NewStatsWidget[User]("stats-spark").
			Stat(tinoleaf.StatMoney("Doanh thu", func(_ tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
				return tinoleaf.Value(140_570_000).Sparkline([]float64{12_500_000, 18_400_000, 15_200_000, 22_100_000}), nil
			}).Color(tinoschema.ColorSuccess)).
			Stat(tinoleaf.StatNumber("Đơn hàng một ngày", func(_ tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
				return tinoleaf.Value(5).Sparkline([]float64{5}), nil
			})).
			Stat(tinoleaf.StatNumber("Đơn hàng cũ", func(_ tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
				return tinoleaf.Value(10), nil
			})),
		tinoleaf.NewStatsWidget[User]("stats-spark-too-long").
			Stat(tinoleaf.StatNumber("Quá dài", func(_ tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
				pts := make([]float64, 61)
				for i := range pts {
					pts[i] = float64(i)
				}
				return tinoleaf.Value(61).Sparkline(pts), nil
			})),
		tinoleaf.NewStatsWidget[User]("stats-spark-nan").
			Stat(tinoleaf.StatNumber("Có NaN", func(_ tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
				return tinoleaf.Value(10).Sparkline([]float64{1, math.NaN(), 3}), nil
			})),
		tinoleaf.NewStatsWidget[User]("stats-spark-inf").
			Stat(tinoleaf.StatNumber("Có Inf", func(_ tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
				return tinoleaf.Value(10).Sparkline([]float64{1, math.Inf(1)}), nil
			})),
	}
}

func TestV119ChartDonutAndFlagsSchema(t *testing.T) {
	s := shopWith(t, v119Widgets)
	res := s.a.Get("/admin/_schema?page=").AssertOK()
	assertSchema(t, "Page", res.Body)

	var page struct {
		Widgets []map[string]any `json:"widgets"`
	}
	if err := json.Unmarshal([]byte(res.Body), &page, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}

	byID := map[string]map[string]any{}
	for _, w := range page.Widgets {
		byID[w["id"].(string)] = w
	}

	legacy := byID["legacy-bar"]
	if legacy["variant"] != "bar" {
		t.Fatalf("legacy variant = %v, want bar", legacy["variant"])
	}
	if _, ok := legacy["table_view"]; ok {
		t.Fatalf("legacy chart unexpectedly has table_view: %v", legacy)
	}
	if _, ok := legacy["csv_download"]; ok {
		t.Fatalf("legacy chart unexpectedly has csv_download: %v", legacy)
	}

	donut := byID["orders-by-status"]
	if donut["variant"] != "donut" || donut["span"] != "side" || donut["table_view"] != true || donut["csv_download"] != true {
		t.Fatalf("donut widget schema = %+v", donut)
	}
}

func TestV119DonutDataAndErrorIsolation(t *testing.T) {
	s := shopWith(t, v119Widgets)

	okRes := s.a.Get("/admin/_widgets/orders-by-status").AssertOK()
	assertSchema(t, "ChartWidgetData", okRes.Body)
	sameJSON(t, []byte(okRes.Body), []byte(`{
		"labels":["Đã thanh toán","Đang giao","Chờ xử lý"],
		"series":[{"name":"Số đơn","values":[80,25,15]}],
		"summary":"120"
	}`))

	for _, id := range []string{"donut-two-series", "donut-negative"} {
		res := s.a.Get("/admin/_widgets/" + id).AssertStatus(500)
		sameJSON(t, []byte(res.Body), []byte(`{"message":"The widget could not be loaded."}`))
	}

	// Sibling widget continues working.
	s.a.Get("/admin/_widgets/legacy-bar").AssertOK()
}

func TestV119StatSparklineValidation(t *testing.T) {
	s := shopWith(t, v119Widgets)

	okRes := s.a.Get("/admin/_widgets/stats-spark").AssertOK()
	assertSchema(t, "StatsData", okRes.Body)

	var data struct {
		Stats []map[string]any `json:"stats"`
	}
	if err := json.Unmarshal([]byte(okRes.Body), &data, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	if len(data.Stats) != 3 {
		t.Fatalf("stats count = %d, want 3", len(data.Stats))
	}
	if _, ok := data.Stats[0]["sparkline"]; !ok {
		t.Fatalf("first stat missing sparkline: %+v", data.Stats[0])
	}
	if _, ok := data.Stats[1]["sparkline"]; ok {
		t.Fatalf("single-point sparkline must be omitted: %+v", data.Stats[1])
	}
	if _, ok := data.Stats[2]["sparkline"]; ok {
		t.Fatalf("default stat must not emit sparkline: %+v", data.Stats[2])
	}

	for _, id := range []string{"stats-spark-too-long", "stats-spark-nan", "stats-spark-inf"} {
		res := s.a.Get("/admin/_widgets/" + id).AssertStatus(500)
		sameJSON(t, []byte(res.Body), []byte(`{"message":"The widget could not be loaded."}`))
	}
}
