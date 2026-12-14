package tinoleaf

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"math"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"

	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/internal/schematest"
	"github.com/tinovn/tinoleaf/go/schema"
)

type testUser struct {
	ID int64
}

func (u testUser) AuthIdentifier() string    { return strconv.FormatInt(u.ID, 10) }
func (u testUser) AuthPassword() string      { return "" }
func (u testUser) AuthRememberToken() string { return "" }

var _ Widget[testUser] = (*StatsWidget[testUser])(nil)

func TestTrendBadge(t *testing.T) {
	cases := []struct {
		name      string
		percent   float64
		locale    Locale
		wantLabel string
		wantColor schema.Color
	}{
		// Ported from Rust trends_read_like_the_design:
		{name: "positive_vi", percent: 12.14, locale: Vi, wantLabel: "+12,1%", wantColor: schema.ColorSuccess},
		{name: "negative_en", percent: -3.0, locale: En, wantLabel: "-3.0%", wantColor: schema.ColorDanger},
		{name: "near_zero_negative_vi", percent: -0.04, locale: Vi, wantLabel: "0,0%", wantColor: schema.ColorNeutral},

		// Both locales for mirror cases:
		{name: "positive_en", percent: 12.14, locale: En, wantLabel: "+12.1%", wantColor: schema.ColorSuccess},
		{name: "negative_vi", percent: -3.0, locale: Vi, wantLabel: "-3,0%", wantColor: schema.ColorDanger},
		{name: "near_zero_negative_en", percent: -0.04, locale: En, wantLabel: "0.0%", wantColor: schema.ColorNeutral},

		// Zero and signed zero:
		{name: "zero_vi", percent: 0, locale: Vi, wantLabel: "0,0%", wantColor: schema.ColorNeutral},
		{name: "zero_en", percent: 0, locale: En, wantLabel: "0.0%", wantColor: schema.ColorNeutral},
		{name: "neg_zero_vi", percent: math.Copysign(0, -1), locale: Vi, wantLabel: "0,0%", wantColor: schema.ColorNeutral},
		{name: "neg_zero_en", percent: math.Copysign(0, -1), locale: En, wantLabel: "0.0%", wantColor: schema.ColorNeutral},
		{name: "near_zero_positive_vi", percent: 0.04, locale: Vi, wantLabel: "0,0%", wantColor: schema.ColorNeutral},
		{name: "near_zero_positive_en", percent: 0.04, locale: En, wantLabel: "0.0%", wantColor: schema.ColorNeutral},

		// Half-away-from-zero rounding (matches Rust f64::round):
		{name: "round_half_up_vi", percent: 12.05, locale: Vi, wantLabel: "+12,1%", wantColor: schema.ColorSuccess},
		{name: "round_half_up_en", percent: 12.05, locale: En, wantLabel: "+12.1%", wantColor: schema.ColorSuccess},
		{name: "round_half_down_vi", percent: -12.05, locale: Vi, wantLabel: "-12,1%", wantColor: schema.ColorDanger},
		{name: "round_half_down_en", percent: -12.05, locale: En, wantLabel: "-12.1%", wantColor: schema.ColorDanger},
		{name: "small_positive_half_vi", percent: 0.05, locale: Vi, wantLabel: "+0,1%", wantColor: schema.ColorSuccess},
		{name: "small_negative_half_en", percent: -0.05, locale: En, wantLabel: "-0.1%", wantColor: schema.ColorDanger},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := trendBadge(tc.percent, tc.locale)
			if got.Label != tc.wantLabel || got.Color != tc.wantColor {
				t.Fatalf("trendBadge(%v, %q) = {%q, %q}, want {%q, %q}",
					tc.percent, tc.locale, got.Label, got.Color, tc.wantLabel, tc.wantColor)
			}
		})
	}
}

func TestStatsWidgetTrendNonFinite(t *testing.T) {
	for _, locale := range []Locale{Vi, En} {
		t.Run(string(locale), func(t *testing.T) {
			w := NewStatsWidget[testUser]("non-finite-trends").
				Stat(StatNumber("NaN", func(WidgetContext[testUser]) (StatValue, error) {
					return Value(10).Trend(math.NaN()), nil
				})).
				Stat(StatNumber("+Inf", func(WidgetContext[testUser]) (StatValue, error) {
					return Value(20).Trend(math.Inf(1)), nil
				})).
				Stat(StatNumber("-Inf", func(WidgetContext[testUser]) (StatValue, error) {
					return Value(30).Trend(math.Inf(-1)), nil
				}))

			p := NewPanel[testUser]("admin").Locale(locale)
			gotAny, err := w.load(WidgetContext[testUser]{Context: context.Background()}, p)
			if err != nil {
				t.Fatalf("load returned unexpected error: %v", err)
			}
			got, ok := gotAny.(schema.StatsData)
			if !ok {
				t.Fatalf("load returned %T, want schema.StatsData", gotAny)
			}
			if len(got.Stats) != 3 {
				t.Fatalf("got %d stats, want 3", len(got.Stats))
			}
			for _, st := range got.Stats {
				if st.Badge != nil {
					t.Errorf("stat %q got badge %+v, want nil for non-finite trend", st.Label, *st.Badge)
				}
			}
			raw, err := json.Marshal(got)
			if err != nil {
				t.Fatalf("marshal StatsData: %v", err)
			}
			schematest.Assert(t, "StatsData", raw)
			if strings.Contains(string(raw), `"badge"`) {
				t.Fatalf("expected badge to be omitted for non-finite trends, got %s", raw)
			}
		})
	}
}

func TestStatsWidgetLoadMatchesShopFixture(t *testing.T) {
	w := NewStatsWidget[testUser]("so-lieu").
		Stat(
			StatMoney("Doanh thu tháng", func(WidgetContext[testUser]) (StatValue, error) {
				return Value(128400000).Trend(12.1), nil
			}).
				Icon(schema.IconCoins).
				Color(schema.ColorSuccess).
				Description("so với tháng trước"),
		).
		Stat(
			StatNumber("Đơn hàng", func(WidgetContext[testUser]) (StatValue, error) {
				return Value(1204), nil
			}).
				Icon(schema.IconClipboard).
				Color(schema.ColorInfo),
		).
		Stat(
			StatNumber("Khách mới", func(WidgetContext[testUser]) (StatValue, error) {
				return Value(86), nil
			}).
				Icon(schema.IconUsers).
				Color(schema.ColorNeutral),
		).
		Stat(
			StatPercent("Tỉ lệ huỷ", func(WidgetContext[testUser]) (StatValue, error) {
				return Value(2.5).Badge("Cần xem", schema.ColorWarning), nil
			}).
				Decimals(1).
				Icon(schema.IconWarning).
				Color(schema.ColorWarning),
		)

	p := NewPanel[testUser]("admin")
	ctx := WidgetContext[testUser]{Context: context.Background()}

	gotAny, err := w.load(ctx, p)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	got, ok := gotAny.(schema.StatsData)
	if !ok {
		t.Fatalf("load returned %T, want schema.StatsData", gotAny)
	}

	raw, err := json.Marshal(got)
	if err != nil {
		t.Fatalf("marshal StatsData: %v", err)
	}
	schematest.Assert(t, "StatsData", raw)

	fixturePath := filepath.Join(schematest.SchemaDir(), "fixtures", "stats-data.shop.json")
	wantRaw, err := os.ReadFile(fixturePath)
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	var gotDoc, wantDoc any
	if err := json.Unmarshal(raw, &gotDoc); err != nil {
		t.Fatalf("unmarshal got: %v", err)
	}
	if err := json.Unmarshal(wantRaw, &wantDoc); err != nil {
		t.Fatalf("unmarshal fixture: %v", err)
	}
	if !reflect.DeepEqual(gotDoc, wantDoc) {
		t.Fatalf("StatsData JSON mismatch:\ngot:  %s\nwant: %s", raw, wantRaw)
	}
}

func TestStatsWidgetLoadOptionsAndOverrides(t *testing.T) {
	tz, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	if err != nil {
		t.Fatalf("load timezone: %v", err)
	}
	user := &testUser{ID: 7}
	type ctxKey struct{}
	baseCtx := context.WithValue(context.Background(), ctxKey{}, "ok")
	var order []string

	w := NewStatsWidget[testUser]("overrides").
		Stat(
			StatMoney("Revenue USD", func(ctx WidgetContext[testUser]) (StatValue, error) {
				order = append(order, "first")
				if ctx.User != user || ctx.Timezone != tz || ctx.Value(ctxKey{}) != "ok" {
					t.Errorf("unexpected context passed to closure: %+v", ctx)
				}
				// Badge wins over Trend; value Description wins over Stat.Description.
				return Value(199950).
					Trend(12.14).
					Badge("Override", schema.ColorInfo).
					Description("from value"), nil
			}).
				Currency("USD").
				Decimals(2).
				Description("from stat"),
		).
		Stat(
			StatNumber("Orders", func(WidgetContext[testUser]) (StatValue, error) {
				order = append(order, "second")
				// Trend formatted in English; Stat.Description kept when value has none.
				return Value(uint64(42)).Trend(12.05), nil
			}).
				Decimals(0).
				Description("fallback description"),
		).
		Stat(
			StatPercent("Float32 and NegZero", func(WidgetContext[testUser]) (StatValue, error) {
				order = append(order, "third")
				return Value(float32(0.1)).Trend(-0.04), nil
			}),
		).
		Stat(
			StatNumber("NegZeroValue", func(WidgetContext[testUser]) (StatValue, error) {
				order = append(order, "fourth")
				return Value(math.Copysign(0, -1)), nil
			}),
		)

	p := NewPanel[testUser]("admin").Locale(En)
	gotAny, err := w.load(WidgetContext[testUser]{Context: baseCtx, User: user, Timezone: tz}, p)
	if err != nil {
		t.Fatalf("load: %v", err)
	}
	wantOrder := []string{"first", "second", "third", "fourth"}
	if !reflect.DeepEqual(order, wantOrder) {
		t.Fatalf("closure order = %v, want %v", order, wantOrder)
	}

	got := gotAny.(schema.StatsData)
	raw, err := json.Marshal(got)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	schematest.Assert(t, "StatsData", raw)

	first := got.Stats[0]
	if first.Currency != "USD" {
		t.Errorf("first.Currency = %q, want USD", first.Currency)
	}
	if first.Decimals == nil || *first.Decimals != 2 {
		t.Errorf("first.Decimals = %v, want 2", first.Decimals)
	}
	if first.Badge == nil || first.Badge.Label != "Override" || first.Badge.Color != schema.ColorInfo {
		t.Errorf("first.Badge = %+v, want {Override info}", first.Badge)
	}
	if first.Description != "from value" {
		t.Errorf("first.Description = %q, want %q", first.Description, "from value")
	}

	second := got.Stats[1]
	if second.Decimals == nil || *second.Decimals != 0 {
		t.Errorf("second.Decimals = %v, want pointer to 0", second.Decimals)
	}
	if second.Badge == nil || second.Badge.Label != "+12.1%" || second.Badge.Color != schema.ColorSuccess {
		t.Errorf("second.Badge = %+v, want {+12.1%% success}", second.Badge)
	}
	if second.Description != "fallback description" {
		t.Errorf("second.Description = %q, want %q", second.Description, "fallback description")
	}

	third := got.Stats[2]
	if third.Value != 0.1 {
		t.Errorf("third.Value = %v, want 0.1", third.Value)
	}
	if third.Badge == nil || third.Badge.Label != "0.0%" || third.Badge.Color != schema.ColorNeutral {
		t.Errorf("third.Badge = %+v, want {0.0%% neutral}", third.Badge)
	}

	fourth := got.Stats[3]
	if fourth.Value != 0 || math.Signbit(fourth.Value) {
		t.Errorf("fourth.Value = %v (signbit=%v), want +0", fourth.Value, math.Signbit(fourth.Value))
	}
	if !strings.Contains(string(raw), `"decimals":0`) {
		t.Errorf("expected explicit decimals:0 in JSON, got %s", raw)
	}
	if strings.Contains(string(raw), `"value":-0`) {
		t.Errorf("expected normalized 0 instead of -0 in JSON, got %s", raw)
	}
}

func TestStatsWidgetLoadEmpty(t *testing.T) {
	w := NewStatsWidget[testUser]("empty")
	gotAny, err := w.load(WidgetContext[testUser]{Context: context.Background()}, NewPanel[testUser]("admin"))
	if err != nil {
		t.Fatalf("load empty widget: %v", err)
	}
	raw, err := json.Marshal(gotAny)
	if err != nil {
		t.Fatalf("marshal empty StatsData: %v", err)
	}
	schematest.Assert(t, "StatsData", raw)
	if string(raw) != `{"stats":[]}` {
		t.Fatalf("empty StatsData JSON = %s, want %s", raw, `{"stats":[]}`)
	}
}

func TestStatsWidgetLoadErrors(t *testing.T) {
	t.Run("closure_sentinel_error_unwrapped", func(t *testing.T) {
		sentinel := errors.New("db unreachable")
		secondCalled := false
		w := NewStatsWidget[testUser]("err").
			Stat(StatNumber("First", func(WidgetContext[testUser]) (StatValue, error) {
				return StatValue{}, sentinel
			})).
			Stat(StatNumber("Second", func(WidgetContext[testUser]) (StatValue, error) {
				secondCalled = true
				return Value(1), nil
			}))

		_, err := w.load(WidgetContext[testUser]{Context: context.Background()}, NewPanel[testUser]("admin"))
		if !errors.Is(err, sentinel) || err != sentinel {
			t.Fatalf("load error = %v, want exact sentinel %v", err, sentinel)
		}
		if secondCalled {
			t.Fatal("expected load to stop on the first closure error")
		}
	})

	t.Run("closure_web_error_keeps_status", func(t *testing.T) {
		webErr := &web.Error{Status: 403, Message: "Forbidden"}
		w := NewStatsWidget[testUser]("web-err").
			Stat(StatNumber("Allowed", func(WidgetContext[testUser]) (StatValue, error) {
				return Value(1), nil
			})).
			Stat(StatNumber("Blocked", func(WidgetContext[testUser]) (StatValue, error) {
				return StatValue{}, webErr
			}))

		_, err := w.load(WidgetContext[testUser]{Context: context.Background()}, NewPanel[testUser]("admin"))
		if !errors.Is(err, webErr) || err != webErr {
			t.Fatalf("load error = %v, want unwrapped %v", err, webErr)
		}
		var got *web.Error
		if !errors.As(err, &got) || got.Status != 403 {
			t.Fatalf("expected *web.Error with status 403, got %v", err)
		}
	})

	nonFiniteCases := []struct {
		name  string
		value StatValue
	}{
		{name: "nan_f64", value: Value(math.NaN())},
		{name: "pos_inf_f64", value: Value(math.Inf(1))},
		{name: "neg_inf_f64", value: Value(math.Inf(-1))},
		{name: "nan_f32", value: Value(float32(math.NaN()))},
		{name: "pos_inf_f32", value: Value(float32(math.Inf(1)))},
		{name: "neg_inf_f32", value: Value(float32(math.Inf(-1)))},
		{name: "zero_stat_value", value: StatValue{}},
	}

	for _, tc := range nonFiniteCases {
		t.Run("non_finite_"+tc.name, func(t *testing.T) {
			w := NewStatsWidget[testUser]("bad-num").
				Stat(StatPercent("Tỉ lệ huỷ", func(WidgetContext[testUser]) (StatValue, error) {
					return tc.value, nil
				}))

			_, err := w.load(WidgetContext[testUser]{Context: context.Background()}, NewPanel[testUser]("admin"))
			want := `the stat "Tỉ lệ huỷ" is not a finite number`
			if err == nil || err.Error() != want {
				t.Fatalf("load error = %v, want %q", err, want)
			}
		})
	}
}

func TestStatsWidgetNodeAndBase(t *testing.T) {
	t.Run("minimal", func(t *testing.T) {
		w := NewStatsWidget[testUser]("so-lieu")
		b := w.base()
		if b.id != "so-lieu" || b.title != "" || b.span != "" || b.canView != nil {
			t.Fatalf("unexpected minimal base: %+v", *b)
		}
		raw, err := json.Marshal(w.node())
		if err != nil {
			t.Fatalf("marshal node: %v", err)
		}
		schematest.Assert(t, "StatsWidget", raw)
		schematest.Assert(t, "Widget", raw)
		if string(raw) != `{"type":"stats","id":"so-lieu"}` {
			t.Fatalf("minimal node JSON = %s, want %s", raw, `{"type":"stats","id":"so-lieu"}`)
		}
	})

	t.Run("configured", func(t *testing.T) {
		ability := func(context.Context, *testUser) error { return nil }
		w := NewStatsWidget[testUser]("tong-quan").
			Title("Tổng quan").
			Span(schema.WidgetSpanMain).
			CanView(ability)

		b := w.base()
		if b.id != "tong-quan" || b.title != "Tổng quan" || b.span != schema.WidgetSpanMain || b.canView == nil {
			t.Fatalf("unexpected configured base: %+v", *b)
		}

		raw, err := json.Marshal(w.node())
		if err != nil {
			t.Fatalf("marshal node: %v", err)
		}
		schematest.Assert(t, "StatsWidget", raw)
		schematest.Assert(t, "Widget", raw)

		var got map[string]any
		if err := json.Unmarshal(raw, &got); err != nil {
			t.Fatalf("unmarshal node: %v", err)
		}
		want := map[string]any{
			"type":  "stats",
			"id":    "tong-quan",
			"title": "Tổng quan",
			"span":  "main",
		}
		if !reflect.DeepEqual(got, want) {
			t.Fatalf("configured node JSON = %s, want %v", raw, want)
		}
	})
}
