package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"testing"
	"time"

	"go.laravel.com/auth"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func loadVN(t *testing.T) *time.Location {
	t.Helper()
	loc, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		t.Fatal(err)
	}
	return loc
}

func TestDashboardPeriodResolvesMidnightVietnamAndMonthStartBoundaries(t *testing.T) {
	loc := loadVN(t)
	vn := func(y int, m time.Month, d, h, min int) time.Time {
		return time.Date(y, m, d, h, min, 0, 0, loc).UTC()
	}

	spec := tinoleaf.StandardDashboardPeriod().
		Preset(tinoschema.PeriodPresetYear, "Năm nay").
		Default(tinoschema.PeriodPreset30d).
		AllowCustom().
		AllowCompare().
		MaxDays(366)

	// 2026-12-21T18:30:00Z is 2026-12-22 01:30 in Asia/Ho_Chi_Minh (UTC+7).
	nowAfterMidnight := time.Date(2026, 12, 21, 18, 30, 0, 0, time.UTC)
	today, err := spec.ResolveAt(nowAfterMidnight, loc, tinoleaf.Vi, tinoleaf.PeriodQuery{
		Period:  "today",
		Compare: "1",
	})
	if err != nil {
		t.Fatalf("resolve today: %v", err)
	}
	if today.Preset != "today" || today.From != "2026-12-22" || today.To != "2026-12-22" || today.Days != 1 {
		t.Fatalf("unexpected today: %+v", today)
	}
	if !today.Start.Equal(vn(2026, 12, 22, 0, 0)) || !today.End.Equal(vn(2026, 12, 23, 0, 0)) {
		t.Fatalf("today bounds = [%v, %v)", today.Start, today.End)
	}
	if nowAfterMidnight.Before(today.Start) || !nowAfterMidnight.Before(today.End) {
		t.Fatalf("01:30 VN must belong to today")
	}
	if today.PrevStart == nil || today.PrevEnd == nil {
		t.Fatalf("expected previous window")
	}
	if !today.PrevStart.Equal(vn(2026, 12, 21, 0, 0)) || !today.PrevEnd.Equal(today.Start) {
		t.Fatalf("today prev = [%v, %v)", today.PrevStart, today.PrevEnd)
	}

	// 7d: [2026-12-16, 2026-12-22], prev: [2026-12-09, 2026-12-15] (PrevEnd == Start).
	seven, err := spec.ResolveAt(nowAfterMidnight, loc, tinoleaf.Vi, tinoleaf.PeriodQuery{
		Period:  "7d",
		Compare: "1",
	})
	if err != nil {
		t.Fatalf("resolve 7d: %v", err)
	}
	if seven.From != "2026-12-16" || seven.To != "2026-12-22" || seven.Days != 7 {
		t.Fatalf("unexpected 7d: %+v", seven)
	}
	if !seven.PrevStart.Equal(vn(2026, 12, 9, 0, 0)) || !seven.PrevEnd.Equal(seven.Start) {
		t.Fatalf("7d prev = [%v, %v)", seven.PrevStart, seven.PrevEnd)
	}

	// Month start right after midnight VN: 2026-11-30T17:05:00Z = 2026-12-01 00:05 VN.
	nowMonthStart := time.Date(2026, 11, 30, 17, 5, 0, 0, time.UTC)
	monthStartToday, err := spec.ResolveAt(nowMonthStart, loc, tinoleaf.Vi, tinoleaf.PeriodQuery{
		Period:  "today",
		Compare: "1",
	})
	if err != nil {
		t.Fatalf("resolve month start: %v", err)
	}
	if monthStartToday.From != "2026-12-01" || !monthStartToday.PrevStart.Equal(vn(2026, 11, 30, 0, 0)) {
		t.Fatalf("unexpected month start today: %+v", monthStartToday)
	}

	// Quarter on 2026-12-01 -> Q4 starts 2026-10-01 (62 days); prev starts 2026-07-31.
	quarter, err := spec.ResolveAt(nowMonthStart, loc, tinoleaf.Vi, tinoleaf.PeriodQuery{
		Period:  "quarter",
		Compare: "1",
	})
	if err != nil {
		t.Fatalf("resolve quarter: %v", err)
	}
	if quarter.From != "2026-10-01" || quarter.To != "2026-12-01" || quarter.Days != 62 {
		t.Fatalf("unexpected quarter: %+v", quarter)
	}
	if !quarter.PrevStart.Equal(vn(2026, 7, 31, 0, 0)) || !quarter.PrevEnd.Equal(quarter.Start) {
		t.Fatalf("quarter prev = [%v, %v)", quarter.PrevStart, quarter.PrevEnd)
	}

	// Custom across leap year (2024-02-28..2024-03-01 = 3 days).
	custom, err := spec.ResolveAt(nowAfterMidnight, loc, tinoleaf.Vi, tinoleaf.PeriodQuery{
		Period:  "custom",
		From:    "2024-02-28",
		To:      "2024-03-01",
		Compare: "1",
	})
	if err != nil {
		t.Fatalf("resolve custom: %v", err)
	}
	if custom.Days != 3 || !custom.PrevStart.Equal(vn(2024, 2, 25, 0, 0)) || !custom.PrevEnd.Equal(custom.Start) {
		t.Fatalf("unexpected custom: %+v", custom)
	}
}

func TestDashboardPeriodBootCheckRejectsInvalidConfigs(t *testing.T) {
	cases := []struct {
		name   string
		period *tinoleaf.DashboardPeriod
	}{
		{"empty presets", tinoleaf.NewDashboardPeriod()},
		{
			"duplicate preset",
			tinoleaf.NewDashboardPeriod().
				Preset(tinoschema.PeriodPresetToday, "Hôm nay").
				Preset(tinoschema.PeriodPresetToday, "Trùng").
				Default(tinoschema.PeriodPresetToday),
		},
		{
			"default not in presets",
			tinoleaf.NewDashboardPeriod().
				Preset(tinoschema.PeriodPresetToday, "Hôm nay").
				Default(tinoschema.PeriodPreset30d),
		},
		{"max_days 0", tinoleaf.StandardDashboardPeriod().MaxDays(0)},
		{"max_days 732", tinoleaf.StandardDashboardPeriod().MaxDays(732)},
		{"default_compare without allow_compare", tinoleaf.StandardDashboardPeriod().DefaultCompare()},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if err := tc.period.Check(); err == nil {
				t.Fatalf("expected boot check error for %s", tc.name)
			}
		})
	}

	valid := tinoleaf.StandardDashboardPeriod().
		Default(tinoschema.PeriodPreset30d).
		AllowCustom().
		AllowCompare().
		DefaultCompare().
		MaxDays(366)
	if err := valid.Check(); err != nil {
		t.Fatalf("valid dashboard_period failed Check(): %v", err)
	}
}

func TestDashboardPeriodHTTPValidationAndWidgetContext(t *testing.T) {
	adminPanel := tinoleaf.NewPanel[User]("admin").
		Path("/admin").
		Locale(tinoleaf.Vi).
		Timezone("Asia/Ho_Chi_Minh").
		Access(viewPanel).
		DashboardPeriod(
			tinoleaf.StandardDashboardPeriod().
				Default(tinoschema.PeriodPreset30d).
				AllowCustom().
				AllowCompare().
				DefaultCompare().
				MaxDays(366),
		).
		Widget(
			tinoleaf.NewStatsWidget[User]("period-stats").
				Stat(
					tinoleaf.StatMoney("Doanh thu", func(ctx tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
						p := tinoleaf.PeriodFromContext(ctx)
						if p == nil || ctx.Period == nil {
							return tinoleaf.StatValue{}, errors.New("missing resolved period")
						}
						current := float64(p.Days) * 100_000
						val := tinoleaf.Value(current).Description(fmt.Sprintf("%s..%s", p.From, p.To))
						if p.PrevStart != nil && p.PrevEnd != nil {
							val = val.ComparePrevious(current, 500_000)
						}
						return val, nil
					}).Icon(tinoschema.IconCoins),
				),
		).
		Widget(
			tinoleaf.NewStatsWidget[User]("hidden-stats").
				CanView(func(context.Context, *User) error { return auth.Deny("denied") }).
				Stat(tinoleaf.StatNumber("Ẩn", func(tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
					return tinoleaf.Value(1), nil
				})),
		).
		Widget(
			tinoleaf.NewChartWidget[User]("rev-chart", "Doanh thu").
				Bar().
				Ranges(
					tinoleaf.ChartRange{Key: "7d", Label: "7 ngày"},
					tinoleaf.ChartRange{Key: "14d", Label: "14 ngày"},
				).
				DefaultRange("14d").
				Load(func(ctx tinoleaf.WidgetContext[User]) (tinoleaf.ChartData, error) {
					days := 14
					switch ctx.Range {
					case "7d":
						days = 7
					case "14d":
						days = 14
					default:
						if ctx.Period != nil {
							days = ctx.Period.Days
						}
					}
					labels := make([]string, days)
					vals := make([]float64, days)
					for i := range days {
						labels[i] = fmt.Sprintf("D%d", i+1)
						vals[i] = 10
					}
					return tinoleaf.NewChartData(labels).Series(tinoleaf.NewChartSeries("Doanh thu", vals)), nil
				}),
		)

	strictPanel := tinoleaf.NewPanel[User]("strict").
		Path("/strict").
		Locale(tinoleaf.En).
		Timezone("Asia/Ho_Chi_Minh").
		Access(viewPanel).
		DashboardPeriod(tinoleaf.StandardDashboardPeriod().Default(tinoschema.PeriodPreset7d)).
		Widget(
			tinoleaf.NewStatsWidget[User]("s").
				Stat(tinoleaf.StatNumber("Count", func(ctx tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
					if ctx.Period == nil {
						return tinoleaf.Value(0), nil
					}
					return tinoleaf.Value(ctx.Period.Days), nil
				})),
		)

	plainPanel := tinoleaf.NewPanel[User]("plain").
		Path("/plain").
		Access(viewPanel).
		Widget(
			tinoleaf.NewStatsWidget[User]("s").
				Stat(tinoleaf.StatNumber("Count", func(ctx tinoleaf.WidgetContext[User]) (tinoleaf.StatValue, error) {
					if ctx.Period != nil {
						return tinoleaf.Value(1), nil
					}
					return tinoleaf.Value(0), nil
				})),
		)

	c := newApp(t, adminPanel, strictPanel, plainPanel)
	c.TravelTo(time.Date(2026, 12, 21, 18, 30, 0, 0, time.UTC)) // 2026-12-22 01:30 VN
	boss := makeUser(t, c, "boss@example.vn", true, false)

	// 1. Dashboard page emits localized Page.period; plain panel omits it.
	dashRes := c.ActingAs(boss).GetJSON("/admin/_schema?page=").AssertOK()
	assertSchema(t, "Page", dashRes.Body)
	var dash tinoschema.Page
	if err := json.Unmarshal([]byte(dashRes.Body), &dash); err != nil {
		t.Fatal(err)
	}
	if dash.Period == nil || dash.Period.DefaultPeriod != tinoschema.PeriodPreset30d || !dash.Period.AllowCustom || !dash.Period.AllowCompare || !dash.Period.DefaultCompare || dash.Period.MaxDays != 366 {
		t.Fatalf("unexpected admin Page.Period: %+v", dash.Period)
	}
	if dash.Period.Presets[0].Label != "Hôm nay" {
		t.Fatalf("vi preset[0] = %q", dash.Period.Presets[0].Label)
	}

	strictRes := c.ActingAs(boss).GetJSON("/strict/_schema?page=").AssertOK()
	assertSchema(t, "Page", strictRes.Body)
	var strictDash tinoschema.Page
	if err := json.Unmarshal([]byte(strictRes.Body), &strictDash); err != nil {
		t.Fatal(err)
	}
	if strictDash.Period == nil || strictDash.Period.Presets[0].Label != "Today" || strictDash.Period.AllowCustom || strictDash.Period.AllowCompare {
		t.Fatalf("unexpected strict Page.Period: %+v", strictDash.Period)
	}

	plainRes := c.ActingAs(boss).GetJSON("/plain/_schema?page=").AssertOK()
	var plainDash tinoschema.Page
	if err := json.Unmarshal([]byte(plainRes.Body), &plainDash); err != nil {
		t.Fatal(err)
	}
	if plainDash.Period != nil {
		t.Fatalf("plain panel should omit period, got %+v", plainDash.Period)
	}

	// 2. Default period (30d, compare=true) emits previous_value + badge.
	resDefault := c.ActingAs(boss).GetJSON("/admin/_widgets/period-stats").AssertOK()
	assertSchema(t, "StatsData", resDefault.Body)
	var statsDefault tinoschema.StatsData
	if err := json.Unmarshal([]byte(resDefault.Body), &statsDefault); err != nil {
		t.Fatal(err)
	}
	if statsDefault.Stats[0].Value != 3_000_000 || statsDefault.Stats[0].PreviousValue != "500.000 đ" || statsDefault.Stats[0].Badge == nil || statsDefault.Stats[0].Badge.Label != "+500,0%" {
		t.Fatalf("unexpected default stats: %+v", statsDefault.Stats[0])
	}

	// 3. Explicit compare=0 disables previous window.
	resNoCmp := c.ActingAs(boss).GetJSON("/admin/_widgets/period-stats?period=7d&compare=0").AssertOK()
	assertSchema(t, "StatsData", resNoCmp.Body)
	var statsNoCmp tinoschema.StatsData
	if err := json.Unmarshal([]byte(resNoCmp.Body), &statsNoCmp); err != nil {
		t.Fatal(err)
	}
	if statsNoCmp.Stats[0].Value != 700_000 || statsNoCmp.Stats[0].Description != "2026-12-16..2026-12-22" || statsNoCmp.Stats[0].PreviousValue != "" || statsNoCmp.Stats[0].Badge != nil {
		t.Fatalf("unexpected compare=0 stats: %+v", statsNoCmp.Stats[0])
	}

	// 4. Custom range.
	resCustom := c.ActingAs(boss).GetJSON("/admin/_widgets/period-stats?period=custom&from=2026-12-01&to=2026-12-10&compare=1").AssertOK()
	var statsCustom tinoschema.StatsData
	if err := json.Unmarshal([]byte(resCustom.Body), &statsCustom); err != nil {
		t.Fatal(err)
	}
	if statsCustom.Stats[0].Value != 1_000_000 || statsCustom.Stats[0].Description != "2026-12-01..2026-12-10" {
		t.Fatalf("unexpected custom stats: %+v", statsCustom.Stats[0])
	}

	// 5. ChartWidget follows dashboard period when ?range= is absent, and prioritizes explicit ?range=.
	chartPeriodRes := c.ActingAs(boss).GetJSON("/admin/_widgets/rev-chart?period=today").AssertOK()
	var chartPeriod tinoschema.ChartWidgetData
	if err := json.Unmarshal([]byte(chartPeriodRes.Body), &chartPeriod); err != nil {
		t.Fatal(err)
	}
	if len(chartPeriod.Labels) != 1 {
		t.Fatalf("expected 1 label for period=today, got %d", len(chartPeriod.Labels))
	}

	chartRangeRes := c.ActingAs(boss).GetJSON("/admin/_widgets/rev-chart?period=30d&range=7d").AssertOK()
	var chartRange tinoschema.ChartWidgetData
	if err := json.Unmarshal([]byte(chartRangeRes.Body), &chartRange); err != nil {
		t.Fatal(err)
	}
	if len(chartRange.Labels) != 7 {
		t.Fatalf("expected 7 labels for explicit range=7d, got %d", len(chartRange.Labels))
	}

	// 6. 422 validation errors.
	badRequests := []struct {
		url   string
		field string
	}{
		{"/admin/_widgets/period-stats?period=custom&from=2026-12-10&to=2026-12-01", "to"},
		{"/admin/_widgets/period-stats?period=custom&from=2025-12-01&to=2026-12-02", "to"},
		{"/admin/_widgets/period-stats?period=custom&from=2026-02-30&to=2026-03-01", "from"},
		{"/admin/_widgets/period-stats?period=custom&from=2026-12-01", "to"},
		{"/admin/_widgets/period-stats?period=999d", "period"},
		{"/admin/_widgets/period-stats?period=7d%27%20OR%201%3D1--", "period"},
		{"/admin/_widgets/period-stats?period=7d&compare=yes", "compare"},
		{"/strict/_widgets/s?period=custom&from=2026-12-01&to=2026-12-05", "period"},
		{"/strict/_widgets/s?period=7d&compare=1", "compare"},
		{"/strict/_widgets/s?period=year", "period"},
	}
	for _, tc := range badRequests {
		res := c.ActingAs(boss).GetJSON(tc.url).AssertStatus(422)
		assertSchema(t, "ValidationError", res.Body)
		var verr tinoschema.ValidationError
		if err := json.Unmarshal([]byte(res.Body), &verr); err != nil {
			t.Fatal(err)
		}
		if len(verr.Errors[tc.field]) == 0 {
			t.Fatalf("expected 422 error on %q for %s, got %s", tc.field, tc.url, res.Body)
		}
	}

	// 7. 403 widget visibility beats 422 period validation.
	c.ActingAs(boss).GetJSON("/admin/_widgets/hidden-stats?period=invalid&compare=yes").AssertForbidden()

	// 8. Panel without dashboard_period ignores period query params.
	plainWidget := c.ActingAs(boss).GetJSON("/plain/_widgets/s?period=invalid&from=bad&compare=1").AssertOK()
	var plainStats tinoschema.StatsData
	if err := json.Unmarshal([]byte(plainWidget.Body), &plainStats); err != nil {
		t.Fatal(err)
	}
	if plainStats.Stats[0].Value != 0 {
		t.Fatalf("expected plain widget value 0, got %v", plainStats.Stats[0].Value)
	}
}
