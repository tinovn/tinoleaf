package tinoleaf

import (
	"context"
	json "encoding/json/v2"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/internal/schematest"
	"github.com/tinovn/tinoleaf/go/schema"
)

var (
	_ Widget[testUser]        = (*ChartWidget[testUser])(nil)
	_ widgetChecker[testUser] = (*ChartWidget[testUser])(nil)
)

func dummyChart(id string) *ChartWidget[testUser] {
	return NewChartWidget[testUser](id, "Doanh thu theo ngày").
		Load(func(WidgetContext[testUser]) (ChartData, error) {
			return NewChartData([]string{"01/12"}), nil
		})
}

func TestChartWidgetSchemaMatchesFixtureAndVariants(t *testing.T) {
	w := NewChartWidget[testUser]("doanh-thu-ngay", "Doanh thu theo ngày").
		Subtitle("Đơn đã thanh toán theo múi giờ cửa hàng").
		Bar().
		Span(schema.WidgetSpanMain).
		Money("VND").
		YAxis(true).
		HighlightLast(true).
		Every(2).
		Ranges(
			ChartRange{Key: "7d", Label: "7 ngày"},
			ChartRange{Key: "14d", Label: "14 ngày"},
			ChartRange{Key: "30d", Label: "30 ngày"},
		).
		DefaultRange("14d").
		Load(func(WidgetContext[testUser]) (ChartData, error) {
			return NewChartData(nil), nil
		})

	raw, err := json.Marshal(w.Schema())
	if err != nil {
		t.Fatalf("marshal ChartWidget: %v", err)
	}
	schematest.Assert(t, "ChartWidget", raw)

	fixtureBytes, err := os.ReadFile(filepath.Join("..", "schema", "v1", "fixtures", "page.shop-dashboard-chart.json"))
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	var page schema.Page
	if err := json.Unmarshal(fixtureBytes, &page); err != nil {
		t.Fatalf("unmarshal fixture: %v", err)
	}
	wantRaw, err := json.Marshal(page.Widgets[1])
	if err != nil {
		t.Fatalf("marshal fixture widget: %v", err)
	}
	if string(raw) != string(wantRaw) {
		t.Fatalf("schema mismatch:\ngot:  %s\nwant: %s", raw, wantRaw)
	}

	variants := []struct {
		name string
		w    *ChartWidget[testUser]
		want schema.ChartVariant
	}{
		{"grouped_bar", NewChartWidget[testUser]("c1", "Cột nhóm").GroupedBar().Number(), schema.ChartVariantGroupedBar},
		{"line", NewChartWidget[testUser]("c2", "Đường").Line().Percent(), schema.ChartVariantLine},
		{"area_hero", NewChartWidget[testUser]("c3", "Hero").AreaHero().Format(schema.ChartValueFormatMoney).Currency("USD"), schema.ChartVariantAreaHero},
	}
	for _, tc := range variants {
		t.Run(tc.name, func(t *testing.T) {
			node := tc.w.Schema()
			if node.Variant != tc.want {
				t.Fatalf("variant = %q, want %q", node.Variant, tc.want)
			}
			b, err := json.Marshal(node)
			if err != nil {
				t.Fatal(err)
			}
			schematest.Assert(t, "ChartWidget", b)
		})
	}
}

func TestChartWidgetCheckRejectsInvalidConfigs(t *testing.T) {
	validSix := dummyChart("six-ranges").
		Ranges(
			ChartRange{Key: "1d", Label: "1 ngày"},
			ChartRange{Key: "3d", Label: "3 ngày"},
			ChartRange{Key: "7d", Label: "7 ngày"},
			ChartRange{Key: "14d", Label: "14 ngày"},
			ChartRange{Key: "30d", Label: "30 ngày"},
			ChartRange{Key: "90d", Label: "90 ngày"},
		).
		DefaultRange("14d")
	p := NewPanel[testUser]("admin").
		Access(func(context.Context, *testUser) error { return nil }).
		Widget(validSix)
	if err := p.checkWidgets(nil); err != nil {
		t.Fatalf("valid 6-range chart failed checkWidgets: %v", err)
	}

	cases := []struct {
		name    string
		widgets []Widget[testUser]
		wantErr string
	}{
		{
			name:    "duplicate widget id",
			widgets: []Widget[testUser]{NewStatsWidget[testUser]("revenue"), dummyChart("revenue")},
			wantErr: "two widgets use the id `revenue`",
		},
		{
			name:    "empty title",
			widgets: []Widget[testUser]{NewChartWidget[testUser]("c", "  ").Load(func(WidgetContext[testUser]) (ChartData, error) { return NewChartData(nil), nil })},
			wantErr: "non-empty title",
		},
		{
			name:    "missing load handler",
			widgets: []Widget[testUser]{NewChartWidget[testUser]("no-load", "Biểu đồ")},
			wantErr: "no Load(..) handler",
		},
		{
			name: "more than 6 ranges",
			widgets: []Widget[testUser]{dummyChart("seven").Ranges(
				ChartRange{Key: "r1", Label: "1"},
				ChartRange{Key: "r2", Label: "2"},
				ChartRange{Key: "r3", Label: "3"},
				ChartRange{Key: "r4", Label: "4"},
				ChartRange{Key: "r5", Label: "5"},
				ChartRange{Key: "r6", Label: "6"},
				ChartRange{Key: "r7", Label: "7"},
			)},
			wantErr: "at most 6",
		},
		{
			name: "default_range not in ranges",
			widgets: []Widget[testUser]{dummyChart("bad-default").Ranges(
				ChartRange{Key: "7d", Label: "7 ngày"},
				ChartRange{Key: "14d", Label: "14 ngày"},
			).DefaultRange("30d")},
			wantErr: "default_range `30d` is not listed in Ranges",
		},
		{
			name:    "default_range with empty ranges",
			widgets: []Widget[testUser]{dummyChart("empty-ranges").DefaultRange("7d")},
			wantErr: "default_range `7d` is not listed in Ranges",
		},
		{
			name: "duplicate range key",
			widgets: []Widget[testUser]{dummyChart("dup-key").Ranges(
				ChartRange{Key: "7d", Label: "7 ngày"},
				ChartRange{Key: "7d", Label: "Một tuần"},
			)},
			wantErr: "duplicate range key `7d`",
		},
		{
			name:    "invalid range slug",
			widgets: []Widget[testUser]{dummyChart("bad-slug").Ranges(ChartRange{Key: "7 Ngày", Label: "7 ngày"})},
			wantErr: "range key `7 Ngày`",
		},
		{
			name:    "empty range label",
			widgets: []Widget[testUser]{dummyChart("empty-label").Ranges(ChartRange{Key: "7d", Label: "  "})},
			wantErr: "non-empty label",
		},
		{
			name:    "every zero",
			widgets: []Widget[testUser]{dummyChart("every-zero").Every(0)},
			wantErr: "Every(0)",
		},
		{
			name:    "every above 31",
			widgets: []Widget[testUser]{dummyChart("every-high").Every(32)},
			wantErr: "Every(32)",
		},
		{
			name:    "invalid currency",
			widgets: []Widget[testUser]{dummyChart("bad-cur").Money("vnd")},
			wantErr: "ISO 4217",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			panel := NewPanel[testUser]("admin").
				Access(func(context.Context, *testUser) error { return nil })
			for _, w := range tc.widgets {
				panel.Widget(w)
			}
			err := panel.checkWidgets(nil)
			if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("checkWidgets() = %v, want error containing %q", err, tc.wantErr)
			}
		})
	}
}

func TestChartWidgetDataRangeTimezoneAndValidation(t *testing.T) {
	vn, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		t.Fatal(err)
	}
	u := &testUser{ID: 7}

	w := NewChartWidget[testUser]("revenue-chart", "Doanh thu theo ngày").
		Bar().
		Money("VND").
		Ranges(
			ChartRange{Key: "7d", Label: "7 ngày"},
			ChartRange{Key: "14d", Label: "14 ngày"},
		).
		DefaultRange("14d").
		Load(func(ctx WidgetContext[testUser]) (ChartData, error) {
			summary := ctx.Timezone.String() + ":" + ctx.Range
			return NewChartData([]string{"01/12", "02/12"}).
				Summary(summary).
				Delta("+12,5%").
				DeltaTone(schema.ColorSuccess).
				Series(NewChartSeries("Doanh thu", []float64{100000, 250000}).Color(schema.ColorSuccess)), nil
		})

	baseCtx := WidgetContext[testUser]{Context: context.Background(), User: u, Timezone: vn}

	// Empty rangeKey resolves to DefaultRange ("14d").
	got, err := w.Data(baseCtx, "")
	if err != nil {
		t.Fatalf("Data default range: %v", err)
	}
	raw, err := json.Marshal(got)
	if err != nil {
		t.Fatal(err)
	}
	schematest.Assert(t, "ChartWidgetData", raw)
	if got.Summary != "Asia/Ho_Chi_Minh:14d" {
		t.Fatalf("summary = %q, want Asia/Ho_Chi_Minh:14d", got.Summary)
	}

	// Explicit valid range ("7d").
	got7, err := w.Data(WidgetContext[testUser]{Context: context.Background(), User: u, Timezone: time.UTC}, "7d")
	if err != nil {
		t.Fatalf("Data 7d range: %v", err)
	}
	if got7.Summary != "UTC:7d" {
		t.Fatalf("summary = %q, want UTC:7d", got7.Summary)
	}

	// Unknown range returns 422.
	_, err = w.Data(baseCtx, "999d")
	if err == nil || web.StatusOf(err) != 422 {
		t.Fatalf("unknown range err = %v (status %d), want 422", err, web.StatusOf(err))
	}
}

func TestChartWidgetDataLimitsLengthAndFiniteChecks(t *testing.T) {
	ctx := WidgetContext[testUser]{Context: context.Background(), User: &testUser{ID: 1}, Timezone: time.UTC}

	// 366 labels and 8 series succeed.
	labels366 := make([]string, 366)
	vals366 := make([]float64, 366)
	for i := range labels366 {
		labels366[i] = "d"
		vals366[i] = 1
	}
	maxOK := NewChartWidget[testUser]("max-ok", "Tối đa").Load(func(WidgetContext[testUser]) (ChartData, error) {
		d := NewChartData(labels366)
		for range 8 {
			d = d.Series(NewChartSeries("S", vals366))
		}
		return d, nil
	})
	got, err := maxOK.Data(ctx, "")
	if err != nil {
		t.Fatalf("366 labels x 8 series failed: %v", err)
	}
	if len(got.Labels) != 366 || len(got.Series) != 8 {
		t.Fatalf("got %d labels, %d series", len(got.Labels), len(got.Series))
	}

	// Empty data serializes as non-null arrays and passes schema.
	empty := NewChartWidget[testUser]("empty", "Trống").Load(func(WidgetContext[testUser]) (ChartData, error) {
		return NewChartData(nil), nil
	})
	emptyData, err := empty.Data(ctx, "")
	if err != nil {
		t.Fatalf("empty data failed: %v", err)
	}
	emptyRaw, err := json.Marshal(emptyData)
	if err != nil {
		t.Fatal(err)
	}
	schematest.Assert(t, "ChartWidgetData", emptyRaw)

	// 367 labels fail.
	tooManyLabels := NewChartWidget[testUser]("too-many-labels", "Quá nhãn").Load(func(WidgetContext[testUser]) (ChartData, error) {
		return NewChartData(make([]string, 367)), nil
	})
	if _, err := tooManyLabels.Data(ctx, ""); err == nil || !strings.Contains(err.Error(), "366") {
		t.Fatalf("367 labels err = %v, want max 366 error", err)
	}

	// 9 series fail.
	tooManySeries := NewChartWidget[testUser]("too-many-series", "Quá chuỗi").Load(func(WidgetContext[testUser]) (ChartData, error) {
		d := NewChartData([]string{"01/12"})
		for range 9 {
			d = d.Series(NewChartSeries("S", []float64{1}))
		}
		return d, nil
	})
	if _, err := tooManySeries.Data(ctx, ""); err == nil || !strings.Contains(err.Error(), "maximum is 8") {
		t.Fatalf("9 series err = %v, want max 8 error", err)
	}

	// Series values length mismatch fails.
	mismatch := NewChartWidget[testUser]("mismatch", "Lệch độ dài").Load(func(WidgetContext[testUser]) (ChartData, error) {
		return NewChartData([]string{"01/12", "02/12"}).Series(NewChartSeries("S", []float64{1})), nil
	})
	if _, err := mismatch.Data(ctx, ""); err == nil || !strings.Contains(err.Error(), "expected 2") {
		t.Fatalf("mismatch err = %v, want length mismatch error", err)
	}

	// NaN / +Inf / -Inf fail.
	for _, bad := range []float64{math.NaN(), math.Inf(1), math.Inf(-1)} {
		w := NewChartWidget[testUser]("non-finite", "Không hữu hạn").Load(func(WidgetContext[testUser]) (ChartData, error) {
			return NewChartData([]string{"01/12", "02/12"}).Series(NewChartSeries("S", []float64{1, bad})), nil
		})
		if _, err := w.Data(ctx, ""); err == nil || !strings.Contains(err.Error(), "non-finite") {
			t.Fatalf("bad=%v err = %v, want non-finite error", bad, err)
		}
	}

	// area_hero rejects > 1 series.
	heroTwo := NewChartWidget[testUser]("hero", "Hero").AreaHero().Load(func(WidgetContext[testUser]) (ChartData, error) {
		return NewChartData([]string{"01/12"}).
			Series(NewChartSeries("A", []float64{1})).
			Series(NewChartSeries("B", []float64{2})), nil
	})
	if _, err := heroTwo.Data(ctx, ""); err == nil || !strings.Contains(err.Error(), "at most 1") {
		t.Fatalf("area_hero 2 series err = %v, want at most 1 error", err)
	}

	// Empty series name fails.
	emptyName := NewChartWidget[testUser]("empty-name", "Tên rỗng").Load(func(WidgetContext[testUser]) (ChartData, error) {
		return NewChartData([]string{"01/12"}).Series(NewChartSeries("   ", []float64{1})), nil
	})
	if _, err := emptyName.Data(ctx, ""); err == nil || !strings.Contains(err.Error(), "empty name") {
		t.Fatalf("empty series name err = %v, want empty name error", err)
	}
}
