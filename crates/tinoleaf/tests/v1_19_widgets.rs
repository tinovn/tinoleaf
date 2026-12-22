//! Schema v1.19 widget builders: `ChartWidget::donut`, `table_view`, `csv_download`, and
//! `StatValue::sparkline`, plus opt-in backward compatibility and isolated widget 500 errors.

mod common;

use common::{User, assert_schema, can_use_panel, user};
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use tinoleaf::prelude::*;

fn app() -> Application {
    let provider = tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
        Panel::make("admin")
            .path("/admin")
            .brand("Tiệm bánh")
            .access(can_use_panel)
            .resource::<common::CategoryResource>()
            .widget(
                ChartWidget::make("legacy-bar", "Doanh thu cũ")
                    .bar()
                    .money("VND")
                    .load(|_| async {
                        Ok(ChartData::new(["01/12", "02/12"])
                            .series(ChartSeries::new("Doanh thu", [100_000_i64, 200_000_i64])))
                    }),
            )
            .widget(
                ChartWidget::make("orders-by-status", "Tỷ trọng đơn theo trạng thái")
                    .donut()
                    .span(WidgetSpan::Side)
                    .number()
                    .table_view(true)
                    .csv_download(true)
                    .load(|_| async {
                        Ok(ChartData::new(["Đã thanh toán", "Đang giao", "Chờ xử lý"])
                            .summary("120")
                            .series(ChartSeries::new("Số đơn", [80_i64, 25_i64, 15_i64])))
                    }),
            )
            .widget(
                ChartWidget::make("donut-two-series", "Donut hai chuỗi")
                    .donut()
                    .load(|_| async {
                        Ok(ChartData::new(["A", "B"])
                            .series(ChartSeries::new("S1", [10_i64, 20_i64]))
                            .series(ChartSeries::new("S2", [5_i64, 15_i64])))
                    }),
            )
            .widget(
                ChartWidget::make("donut-negative", "Donut số âm")
                    .donut()
                    .load(|_| async {
                        Ok(ChartData::new(["A", "B"]).series(ChartSeries::new("S1", [10_i64, -1_i64])))
                    }),
            )
            .widget(
                StatsWidget::make("stats-spark")
                    .stat(
                        Stat::money("Doanh thu", |_| async {
                            Ok(StatValue::new(140_570_000_i64).sparkline([
                                12_500_000_i64,
                                18_400_000,
                                15_200_000,
                                22_100_000,
                            ]))
                        })
                        .color(Color::Success),
                    )
                    .stat(Stat::number("Đơn hàng một ngày", |_| async {
                        Ok(StatValue::new(5_i64).sparkline([5_i64]))
                    }))
                    .stat(Stat::number("Đơn hàng cũ", |_| async {
                        Ok(StatValue::new(10_i64))
                    })),
            )
            .widget(
                StatsWidget::make("stats-spark-too-long").stat(Stat::number("Quá dài", |_| async {
                    let points: Vec<i64> = (0..61).collect();
                    Ok(StatValue::new(61_i64).sparkline(points))
                })),
            )
            .widget(
                StatsWidget::make("stats-spark-nan").stat(Stat::number("Có NaN", |_| async {
                    Ok(StatValue::new(10_i64).sparkline([1.0_f64, f64::NAN, 3.0]))
                })),
            )
            .widget(
                StatsWidget::make("stats-spark-inf").stat(Stat::number("Có Inf", |_| async {
                    Ok(StatValue::new(10_i64).sparkline([1.0_f64, f64::INFINITY]))
                })),
            )
    });
    common::configure_with(provider).create()
}

async fn widget(app: &Application, u: &User, id: &str) -> laravel::testing::TestResponse {
    app.get(format!("/admin/_widgets/{id}"))
        .header("accept", "application/json")
        .acting_as(u)
        .await
}

#[laravel::test(app = app)]
async fn default_off_chart_and_donut_schema_flags(app: Application) {
    let admin = user("admin").await;
    let page = app
        .get("/admin/_schema?page=")
        .header("accept", "application/json")
        .acting_as(&admin)
        .await
        .assert_ok()
        .json();
    assert_schema("Page", &page);
    let widgets = page["widgets"].as_array().unwrap();

    let legacy = widgets.iter().find(|w| w["id"] == "legacy-bar").unwrap();
    assert_eq!(legacy["variant"], "bar");
    assert!(legacy.get("table_view").is_none());
    assert!(legacy.get("csv_download").is_none());

    let donut = widgets.iter().find(|w| w["id"] == "orders-by-status").unwrap();
    assert_eq!(donut["variant"], "donut");
    assert_eq!(donut["span"], "side");
    assert_eq!(donut["table_view"], true);
    assert_eq!(donut["csv_download"], true);
}

#[laravel::test(app = app)]
async fn donut_data_accepts_single_non_negative_series_and_isolates_invalid_data(app: Application) {
    let admin = user("admin").await;

    let ok = widget(&app, &admin, "orders-by-status").await.assert_ok().json();
    assert_schema("ChartWidgetData", &ok);
    assert_eq!(ok["summary"], "120");
    assert_eq!(ok["series"][0]["values"], json!([80, 25, 15]));

    for bad_id in ["donut-two-series", "donut-negative"] {
        let res = widget(&app, &admin, bad_id).await;
        res.assert_status(500);
        assert_eq!(res.json(), json!({ "message": "The widget could not be loaded." }));
    }

    // Sibling widgets still succeed.
    widget(&app, &admin, "legacy-bar").await.assert_ok();
}

#[laravel::test(app = app)]
async fn stat_sparkline_emits_valid_omits_short_and_rejects_too_long_or_non_finite(app: Application) {
    let admin = user("admin").await;

    let ok = widget(&app, &admin, "stats-spark").await.assert_ok().json();
    assert_schema("StatsData", &ok);
    let stats: &Vec<Value> = ok["stats"].as_array().unwrap();
    assert_eq!(
        stats[0]["sparkline"],
        json!([12_500_000, 18_400_000, 15_200_000, 22_100_000])
    );
    // 1-point sparkline is omitted to satisfy minItems: 2.
    assert!(stats[1].get("sparkline").is_none());
    // Default stat without sparkline omits the key completely.
    assert!(stats[2].get("sparkline").is_none());

    for bad_id in ["stats-spark-too-long", "stats-spark-nan", "stats-spark-inf"] {
        let res = widget(&app, &admin, bad_id).await;
        res.assert_status(500);
        assert_eq!(res.json(), json!({ "message": "The widget could not be loaded." }));
    }
}

#[test]
fn chart_builder_flags_can_be_toggled_off_cleanly() {
    let chart = ChartWidget::<User>::make("toggle-check", "Kiểm cờ")
        .bar()
        .table_view(true)
        .csv_download(true)
        .table_view(false)
        .csv_download(false)
        .load(|_| async { Ok(ChartData::new(["A"])) });
    let json = serde_json::to_value(chart.schema()).unwrap();
    assert!(json.get("table_view").is_none());
    assert!(json.get("csv_download").is_none());
}
