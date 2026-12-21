//! Unit and HTTP integration tests for `DashboardPeriod` (schema v1.14).

mod common;

use laravel::testing::prelude::*;
use laravel::time::{Timestamp, civil};
use tinoleaf::prelude::*;
use tinoleaf::{PeriodQuery, TinoleafServiceProvider};

use common::{CategoryResource, TestRenderer, assert_schema, can_use_panel, configure_with, user};

fn vn(year: i16, month: i8, day: i8, hour: i8, minute: i8) -> Timestamp {
    civil::date(year, month, day)
        .at(hour, minute, 0, 0)
        .in_tz("Asia/Ho_Chi_Minh")
        .unwrap()
        .timestamp()
}

fn utc(year: i16, month: i8, day: i8, hour: i8, minute: i8) -> Timestamp {
    civil::date(year, month, day)
        .at(hour, minute, 0, 0)
        .in_tz("UTC")
        .unwrap()
        .timestamp()
}

#[test]
fn resolves_midnight_vietnam_and_month_start_boundaries_with_non_overlapping_previous() {
    let spec = DashboardPeriod::standard()
        .preset(PeriodKind::Year, "Năm nay")
        .default_period(PeriodKind::Days30)
        .allow_custom()
        .allow_compare()
        .max_days(366);

    // 2026-12-21T18:30:00Z is 2026-12-22 01:30 in Asia/Ho_Chi_Minh (UTC+7).
    let now_after_vn_midnight = utc(2026, 12, 21, 18, 30);
    let today = spec
        .resolve_at(
            &PeriodQuery {
                period: Some("today"),
                compare: Some("1"),
                ..Default::default()
            },
            "Asia/Ho_Chi_Minh",
            Locale::Vi,
            now_after_vn_midnight,
        )
        .unwrap();

    assert_eq!(today.preset, "today");
    assert_eq!(today.from, "2026-12-22");
    assert_eq!(today.to, "2026-12-22");
    assert_eq!(today.days, 1);
    assert_eq!(today.start, vn(2026, 12, 22, 0, 0));
    assert_eq!(today.end, vn(2026, 12, 23, 0, 0));
    // An order placed at 2026-12-21T18:30:00Z (01:30 VN on 22 Dec) is inside `today`, not yesterday.
    assert!(now_after_vn_midnight >= today.start && now_after_vn_midnight < today.end);
    let (prev_start, prev_end) = today.previous.expect("previous window");
    assert_eq!(prev_start, vn(2026, 12, 21, 0, 0));
    assert_eq!(prev_end, today.start);
    assert!(!(now_after_vn_midnight >= prev_start && now_after_vn_midnight < prev_end));

    // 7d window: [2026-12-16 00:00 VN, 2026-12-23 00:00 VN); previous: [2026-12-09 00:00 VN, 2026-12-16 00:00 VN).
    let seven = spec
        .resolve_at(
            &PeriodQuery {
                period: Some("7d"),
                compare: Some("1"),
                ..Default::default()
            },
            "Asia/Ho_Chi_Minh",
            Locale::Vi,
            now_after_vn_midnight,
        )
        .unwrap();
    assert_eq!(seven.from, "2026-12-16");
    assert_eq!(seven.to, "2026-12-22");
    assert_eq!(seven.days, 7);
    assert_eq!(seven.start, vn(2026, 12, 16, 0, 0));
    assert_eq!(seven.end, vn(2026, 12, 23, 0, 0));
    let (p7_start, p7_end) = seven.previous.unwrap();
    assert_eq!(p7_start, vn(2026, 12, 9, 0, 0));
    assert_eq!(p7_end, seven.start);

    // First day of month right after midnight VN: 2026-11-30T17:05:00Z = 2026-12-01 00:05 VN.
    let now_month_start = utc(2026, 11, 30, 17, 5);
    let month_start_today = spec
        .resolve_at(
            &PeriodQuery {
                period: Some("today"),
                compare: Some("1"),
                ..Default::default()
            },
            "Asia/Ho_Chi_Minh",
            Locale::Vi,
            now_month_start,
        )
        .unwrap();
    assert_eq!(month_start_today.from, "2026-12-01");
    assert_eq!(month_start_today.to, "2026-12-01");
    assert_eq!(month_start_today.start, vn(2026, 12, 1, 0, 0));
    assert_eq!(month_start_today.previous.unwrap().0, vn(2026, 11, 30, 0, 0));
    assert_eq!(month_start_today.previous.unwrap().1, vn(2026, 12, 1, 0, 0));

    // Quarter on 2026-12-01 -> Q4 starts 2026-10-01 (31 Oct + 30 Nov + 1 Dec = 62 days).
    let quarter = spec
        .resolve_at(
            &PeriodQuery {
                period: Some("quarter"),
                compare: Some("1"),
                ..Default::default()
            },
            "Asia/Ho_Chi_Minh",
            Locale::Vi,
            now_month_start,
        )
        .unwrap();
    assert_eq!(quarter.from, "2026-10-01");
    assert_eq!(quarter.to, "2026-12-01");
    assert_eq!(quarter.days, 62);
    assert_eq!(quarter.start, vn(2026, 10, 1, 0, 0));
    assert_eq!(quarter.end, vn(2026, 12, 2, 0, 0));
    let (pq_start, pq_end) = quarter.previous.unwrap();
    assert_eq!(pq_start, vn(2026, 7, 31, 0, 0));
    assert_eq!(pq_end, quarter.start);

    // Custom range across leap year boundary (2024-02-28..2024-03-01 = 3 days).
    let custom = spec
        .resolve_at(
            &PeriodQuery {
                period: Some("custom"),
                from: Some("2024-02-28"),
                to: Some("2024-03-01"),
                compare: Some("1"),
            },
            "Asia/Ho_Chi_Minh",
            Locale::Vi,
            now_after_vn_midnight,
        )
        .unwrap();
    assert_eq!(custom.preset, "custom");
    assert_eq!(custom.days, 3);
    assert_eq!(custom.start, vn(2024, 2, 28, 0, 0));
    assert_eq!(custom.end, vn(2024, 3, 2, 0, 0));
    assert_eq!(custom.previous.unwrap(), (vn(2024, 2, 25, 0, 0), vn(2024, 2, 28, 0, 0)));
}

#[test]
fn panel_check_rejects_invalid_dashboard_period_configs() {
    let base = || {
        Panel::make("admin")
            .access(can_use_panel)
            .resource::<CategoryResource>()
    };

    assert!(base().dashboard_period(DashboardPeriod::new()).check().is_err());

    assert!(
        base()
            .dashboard_period(
                DashboardPeriod::new()
                    .preset(PeriodKind::Today, "Hôm nay")
                    .preset(PeriodKind::Today, "Trùng")
                    .default_period(PeriodKind::Today),
            )
            .check()
            .is_err()
    );

    assert!(
        base()
            .dashboard_period(
                DashboardPeriod::new()
                    .preset(PeriodKind::Today, "Hôm nay")
                    .default_period(PeriodKind::Days30),
            )
            .check()
            .is_err()
    );

    assert!(
        base()
            .dashboard_period(DashboardPeriod::standard().max_days(0))
            .check()
            .is_err()
    );

    assert!(
        base()
            .dashboard_period(DashboardPeriod::standard().max_days(732))
            .check()
            .is_err()
    );

    assert!(
        base()
            .dashboard_period(DashboardPeriod::standard().default_compare())
            .check()
            .is_err()
    );

    assert!(
        base()
            .dashboard_period(
                DashboardPeriod::standard()
                    .default_period(PeriodKind::Days30)
                    .allow_custom()
                    .allow_compare()
                    .default_compare()
                    .max_days(366),
            )
            .check()
            .is_ok()
    );
}

fn app_with_dashboard_period() -> Application {
    let provider = TinoleafServiceProvider::<TestRenderer>::new()
        .panel(|| {
            Panel::make("admin")
                .path("/admin")
                .locale(Locale::Vi)
                .timezone("Asia/Ho_Chi_Minh")
                .access(can_use_panel)
                .dashboard_period(
                    DashboardPeriod::standard()
                        .default_period(PeriodKind::Days30)
                        .allow_custom()
                        .allow_compare()
                        .default_compare()
                        .max_days(366),
                )
                .resource::<CategoryResource>()
                .widget(
                    StatsWidget::make("period-stats").stat(
                        Stat::money("Doanh thu", |ctx| async move {
                            let p = ctx.period().expect("period resolved");
                            let current = i64::from(p.days) * 100_000;
                            let mut val = StatValue::new(current).description(format!("{}..{}", p.from, p.to));
                            if p.previous.is_some() {
                                val = val.compare_previous(current as f64, 500_000.0);
                            }
                            Ok(val)
                        })
                        .icon(Icon::Coins),
                    ),
                )
                .widget(
                    StatsWidget::make("hidden-stats")
                        .can_view(|_| false)
                        .stat(Stat::number("Ẩn", |_| async { Ok(StatValue::new(1)) })),
                )
                .widget(
                    ChartWidget::make("rev-chart", "Doanh thu")
                        .bar()
                        .ranges([("7d", "7 ngày"), ("14d", "14 ngày")])
                        .default_range("14d")
                        .load(|ctx| async move {
                            let days = match ctx.range() {
                                Some("7d") => 7,
                                Some("14d") => 14,
                                _ => ctx.period().map_or(14, |p| p.days as usize),
                            };
                            let labels: Vec<String> = (1..=days).map(|i| format!("D{i}")).collect();
                            let values = vec![10_i64; days];
                            Ok(ChartData::new(labels).series(ChartSeries::new("Doanh thu", values)))
                        }),
                )
        })
        .panel(|| {
            Panel::make("strict")
                .path("/strict")
                .locale(Locale::En)
                .timezone("Asia/Ho_Chi_Minh")
                .access(can_use_panel)
                .dashboard_period(DashboardPeriod::standard().default_period(PeriodKind::Days7))
                .resource::<CategoryResource>()
                .widget(StatsWidget::make("s").stat(Stat::number("Count", |ctx| async move {
                    Ok(StatValue::new(ctx.period().map_or(0, |p| p.days)))
                })))
        })
        .panel(|| {
            Panel::make("plain")
                .path("/plain")
                .access(can_use_panel)
                .resource::<CategoryResource>()
                .widget(StatsWidget::make("s").stat(Stat::number("Count", |ctx| async move {
                    Ok(StatValue::new(i32::from(ctx.period().is_some())))
                })))
        });
    configure_with(provider).create()
}

#[laravel::test(app = app_with_dashboard_period)]
async fn http_period_schema_validation_and_widget_context(app: Application) -> laravel::Result<()> {
    app.travel_to(utc(2026, 12, 21, 18, 30)); // 2026-12-22 01:30 VN
    let admin = user("admin").await;

    // 1. Dashboard page emits localized Page.period; list page and plain panel omit it.
    let dash = app.get("/admin/_schema?page=").acting_as(&admin).await;
    dash.assert_ok();
    let dash_json = dash.json();
    assert_schema("Page", &dash_json);
    assert_eq!(dash_json["period"]["default_period"], "30d");
    assert_eq!(dash_json["period"]["allow_custom"], true);
    assert_eq!(dash_json["period"]["allow_compare"], true);
    assert_eq!(dash_json["period"]["default_compare"], true);
    assert_eq!(dash_json["period"]["max_days"], 366);
    assert_eq!(dash_json["period"]["presets"][0]["label"], "Hôm nay");

    let list = app.get("/admin/_schema?page=categories").acting_as(&admin).await;
    list.assert_ok();
    assert!(list.json().get("period").is_none());

    let strict_dash = app.get("/strict/_schema?page=").acting_as(&admin).await;
    strict_dash.assert_ok();
    assert_eq!(strict_dash.json()["period"]["presets"][0]["label"], "Today");
    assert!(strict_dash.json()["period"].get("allow_custom").is_none());
    assert!(strict_dash.json()["period"].get("allow_compare").is_none());

    let plain_dash = app.get("/plain/_schema?page=").acting_as(&admin).await;
    plain_dash.assert_ok();
    assert!(plain_dash.json().get("period").is_none());

    // 2. StatsWidget receives default period (30d, compare=true) and formats previous_value.
    let res_default = app.get("/admin/_widgets/period-stats").acting_as(&admin).await;
    res_default.assert_ok();
    assert_schema("StatsData", &res_default.json());
    assert_eq!(res_default.json()["stats"][0]["value"], 3_000_000);
    assert_eq!(res_default.json()["stats"][0]["previous_value"], "500.000 đ");
    assert_eq!(res_default.json()["stats"][0]["badge"]["label"], "+500,0%");

    // 3. Explicit compare=0 disables previous window and omits previous_value & trend badge.
    let res_no_cmp = app
        .get("/admin/_widgets/period-stats?period=7d&compare=0")
        .acting_as(&admin)
        .await;
    res_no_cmp.assert_ok();
    assert_schema("StatsData", &res_no_cmp.json());
    assert_eq!(res_no_cmp.json()["stats"][0]["value"], 700_000);
    assert_eq!(res_no_cmp.json()["stats"][0]["description"], "2026-12-16..2026-12-22");
    assert!(res_no_cmp.json()["stats"][0].get("previous_value").is_none());
    assert!(res_no_cmp.json()["stats"][0].get("badge").is_none());

    // 4. Custom period valid range.
    let res_custom = app
        .get("/admin/_widgets/period-stats?period=custom&from=2026-12-01&to=2026-12-10&compare=1")
        .acting_as(&admin)
        .await;
    res_custom.assert_ok();
    assert_eq!(res_custom.json()["stats"][0]["value"], 1_000_000);
    assert_eq!(res_custom.json()["stats"][0]["description"], "2026-12-01..2026-12-10");

    // 5. ChartWidget follows dashboard period when ?range= is absent, and prioritizes explicit ?range=.
    let chart_by_period = app
        .get("/admin/_widgets/rev-chart?period=today")
        .acting_as(&admin)
        .await;
    chart_by_period.assert_ok();
    assert_eq!(chart_by_period.json()["labels"].as_array().unwrap().len(), 1);

    let chart_by_local_range = app
        .get("/admin/_widgets/rev-chart?period=30d&range=7d")
        .acting_as(&admin)
        .await;
    chart_by_local_range.assert_ok();
    assert_eq!(chart_by_local_range.json()["labels"].as_array().unwrap().len(), 7);

    // 6. 422 validation errors (from > to, > max_days, unknown preset, SQL-like string, disabled custom/compare).
    for (url, expected_field) in [
        (
            "/admin/_widgets/period-stats?period=custom&from=2026-12-10&to=2026-12-01",
            "to",
        ),
        (
            "/admin/_widgets/period-stats?period=custom&from=2025-12-01&to=2026-12-02",
            "to",
        ),
        (
            "/admin/_widgets/period-stats?period=custom&from=2026-02-30&to=2026-03-01",
            "from",
        ),
        ("/admin/_widgets/period-stats?period=custom&from=2026-12-01", "to"),
        ("/admin/_widgets/period-stats?period=999d", "period"),
        ("/admin/_widgets/period-stats?period=7d%27%20OR%201%3D1--", "period"),
        ("/admin/_widgets/period-stats?period=7d&compare=yes", "compare"),
        (
            "/strict/_widgets/s?period=custom&from=2026-12-01&to=2026-12-05",
            "period",
        ),
        ("/strict/_widgets/s?period=7d&compare=1", "compare"),
        ("/strict/_widgets/s?period=year", "period"),
    ] {
        let res = app
            .get(url)
            .header("accept", "application/json")
            .acting_as(&admin)
            .await;
        res.assert_status(422);
        assert_schema("ValidationError", &res.json());
        assert!(
            res.json()["errors"].get(expected_field).is_some(),
            "expected error on `{expected_field}` for {url}, got {}",
            res.json()
        );
    }

    // 7. 403 widget visibility beats 422 period validation.
    let hidden = app
        .get("/admin/_widgets/hidden-stats?period=invalid&compare=yes")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await;
    hidden.assert_status(403);

    // 8. Panel without dashboard_period ignores period query params (100% backward compatible).
    let plain_res = app
        .get("/plain/_widgets/s?period=invalid&from=bad&compare=1")
        .acting_as(&admin)
        .await;
    plain_res.assert_ok();
    assert_eq!(plain_res.json()["stats"][0]["value"], 0);

    Ok(())
}
