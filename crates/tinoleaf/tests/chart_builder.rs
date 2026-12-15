//! Unit and boot-check tests for `ChartWidget` builder, schema emission, `Panel::check`, and `data()`.

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use serde_json::{Value, json};
use tinoleaf::prelude::*;

struct Staff {
    is_admin: bool,
}

fn admin(user: &Staff) -> bool {
    user.is_admin
}

fn schema_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../schema/v1")
}

fn assert_json_schema(def: &str, value: &Value) {
    let text = fs::read_to_string(schema_dir().join("tinoleaf.schema.json")).unwrap();
    let mut root: Value = serde_json::from_str(&text).unwrap();
    root["$ref"] = Value::from(format!("#/$defs/{def}"));
    let validator = jsonschema::draft202012::new(&root).unwrap();
    let errs: Vec<String> = validator
        .iter_errors(value)
        .map(|err| format!("{err} at {}", err.instance_path()))
        .collect();
    assert!(errs.is_empty(), "{def} schema errors: {errs:#?}\nvalue: {value}");
}

fn base_panel() -> Panel<Staff> {
    Panel::make("admin").access(admin)
}

fn dummy_chart(id: &str) -> ChartWidget<Staff> {
    ChartWidget::make(id, "Doanh thu theo ngày").load(|_ctx| async { Ok(ChartData::new(["01/12"])) })
}

#[test]
fn chart_schema_matches_fixture_and_covers_all_variants() {
    let widget = ChartWidget::<Staff>::make("doanh-thu-ngay", "Doanh thu theo ngày")
        .subtitle("Đơn đã thanh toán theo múi giờ cửa hàng")
        .bar()
        .span(WidgetSpan::Main)
        .money("VND")
        .y_axis(true)
        .highlight_last(true)
        .every(2)
        .ranges([("7d", "7 ngày"), ("14d", "14 ngày"), ("30d", "30 ngày")])
        .default_range("14d")
        .load(|_ctx| async { Ok(ChartData::new(Vec::<String>::new())) });

    let emitted = serde_json::to_value(widget.schema()).unwrap();
    assert_json_schema("ChartWidget", &emitted);

    let fixture_text = fs::read_to_string(schema_dir().join("fixtures/page.shop-dashboard-chart.json")).unwrap();
    let fixture: Value = serde_json::from_str(&fixture_text).unwrap();
    assert_eq!(emitted, fixture["widgets"][1]);

    for (built, expected_variant, expected_format) in [
        (
            ChartWidget::<Staff>::make("c1", "Cột nhóm").grouped_bar().number(),
            "grouped_bar",
            Some("number"),
        ),
        (
            ChartWidget::<Staff>::make("c2", "Đường").line().percent(),
            "line",
            Some("percent"),
        ),
        (
            ChartWidget::<Staff>::make("c3", "Hero")
                .area_hero()
                .format(ChartValueFormat::Money)
                .currency("USD"),
            "area_hero",
            Some("money"),
        ),
    ] {
        let value = serde_json::to_value(built.schema()).unwrap();
        assert_json_schema("ChartWidget", &value);
        assert_eq!(value["variant"], expected_variant);
        assert_eq!(value["format"].as_str(), expected_format);
    }
}

#[test]
fn panel_check_rejects_invalid_chart_configurations() {
    // Valid chart with 6 ranges boots cleanly.
    let valid_six = dummy_chart("six-ranges")
        .ranges([
            ("1d", "1 ngày"),
            ("3d", "3 ngày"),
            ("7d", "7 ngày"),
            ("14d", "14 ngày"),
            ("30d", "30 ngày"),
            ("90d", "90 ngày"),
        ])
        .default_range("14d");
    base_panel().widget(valid_six).check().unwrap();

    // Duplicate widget id.
    let dup = base_panel()
        .widget(StatsWidget::<Staff>::make("revenue"))
        .widget(dummy_chart("revenue"))
        .check()
        .unwrap_err()
        .to_string();
    assert!(dup.contains("two widgets use the id `revenue`"), "{dup}");

    // Empty title.
    let empty_title = base_panel()
        .widget(ChartWidget::<Staff>::make("c", "   ").load(|_| async { Ok(ChartData::new(Vec::<String>::new())) }))
        .check()
        .unwrap_err()
        .to_string();
    assert!(empty_title.contains("non-empty title"), "{empty_title}");

    // Missing load handler.
    let missing_load = base_panel()
        .widget(ChartWidget::<Staff>::make("no-load", "Biểu đồ"))
        .check()
        .unwrap_err()
        .to_string();
    assert!(missing_load.contains("no `.load(..)` handler"), "{missing_load}");

    // More than 6 ranges.
    let seven = dummy_chart("too-many").ranges([
        ("r1", "1"),
        ("r2", "2"),
        ("r3", "3"),
        ("r4", "4"),
        ("r5", "5"),
        ("r6", "6"),
        ("r7", "7"),
    ]);
    let too_many_err = base_panel().widget(seven).check().unwrap_err().to_string();
    assert!(too_many_err.contains("at most 6"), "{too_many_err}");

    // default_range not in ranges.
    let bad_default = dummy_chart("bad-default")
        .ranges([("7d", "7 ngày"), ("14d", "14 ngày")])
        .default_range("30d");
    let bad_default_err = base_panel().widget(bad_default).check().unwrap_err().to_string();
    assert!(
        bad_default_err.contains("default_range `30d` is not listed in `ranges`"),
        "{bad_default_err}"
    );

    // default_range set when ranges is empty.
    let empty_ranges_default = dummy_chart("empty-ranges").default_range("7d");
    let err = base_panel()
        .widget(empty_ranges_default)
        .check()
        .unwrap_err()
        .to_string();
    assert!(err.contains("default_range `7d` is not listed in `ranges`"), "{err}");

    // Duplicate range key.
    let dup_key = dummy_chart("dup-key").ranges([("7d", "7 ngày"), ("7d", "Một tuần")]);
    let err = base_panel().widget(dup_key).check().unwrap_err().to_string();
    assert!(err.contains("duplicate range key `7d`"), "{err}");

    // Invalid range slug.
    let bad_key = dummy_chart("bad-key").range("7 Ngày", "7 ngày");
    let err = base_panel().widget(bad_key).check().unwrap_err().to_string();
    assert!(err.contains("range key `7 Ngày`"), "{err}");

    // Empty range label.
    let empty_label = dummy_chart("empty-label").range("7d", " ");
    let err = base_panel().widget(empty_label).check().unwrap_err().to_string();
    assert!(err.contains("non-empty label"), "{err}");

    // every out of 1..=31.
    for bad_every in [0u8, 32u8] {
        let err = base_panel()
            .widget(dummy_chart("bad-every").every(bad_every))
            .check()
            .unwrap_err()
            .to_string();
        assert!(err.contains("every("), "{err}");
    }

    // Invalid currency.
    let bad_currency = dummy_chart("bad-cur").money("vnd");
    let err = base_panel().widget(bad_currency).check().unwrap_err().to_string();
    assert!(err.contains("ISO 4217"), "{err}");
}

#[laravel::test]
async fn chart_data_passes_range_and_timezone_and_validates_payload() {
    let widget = ChartWidget::<Staff>::make("revenue-chart", "Doanh thu theo ngày")
        .bar()
        .money("VND")
        .ranges([("7d", "7 ngày"), ("14d", "14 ngày")])
        .default_range("14d")
        .load(|ctx| async move {
            let tag = format!("{}:{}", ctx.timezone(), ctx.range().unwrap_or("none"));
            Ok(ChartData::new(["01/12", "02/12"])
                .summary(tag)
                .delta("+12,5%")
                .delta_tone(Color::Success)
                .series(ChartSeries::new("Doanh thu", [100_000_i64, 250_000_i64]).color(Color::Success)))
        });

    let user = Arc::new(Staff { is_admin: true });

    // None falls back to default_range ("14d").
    let default_data = widget
        .data(WidgetContext::new(user.clone(), "Asia/Ho_Chi_Minh"), None)
        .await
        .unwrap();
    let default_json = serde_json::to_value(&default_data).unwrap();
    assert_json_schema("ChartWidgetData", &default_json);
    assert_eq!(default_data.summary.as_deref(), Some("Asia/Ho_Chi_Minh:14d"));
    assert_eq!(default_json["series"][0]["values"], json!([100_000, 250_000]));

    // Explicit valid range ("7d").
    let seven_data = widget
        .data(WidgetContext::new(user.clone(), "UTC"), Some("7d"))
        .await
        .unwrap();
    assert_eq!(seven_data.summary.as_deref(), Some("UTC:7d"));

    // Invalid range is rejected with 422.
    let err = widget
        .data(WidgetContext::new(user.clone(), "Asia/Ho_Chi_Minh"), Some("999d"))
        .await
        .unwrap_err();
    assert_eq!(err.status().as_u16(), 422);
}

#[laravel::test]
async fn chart_data_enforces_limits_matching_lengths_and_finite_numbers() {
    let user = Arc::new(Staff { is_admin: true });
    let ctx = || WidgetContext::new(user.clone(), "Asia/Ho_Chi_Minh");

    // 366 labels and 8 series pass.
    let max_ok = ChartWidget::<Staff>::make("max-ok", "Tối đa").load(|_| async {
        let labels: Vec<String> = (0..366).map(|i| format!("d{i}")).collect();
        let mut data = ChartData::new(labels);
        for s in 0..8 {
            data = data.series(ChartSeries::new(format!("S{s}"), vec![1_i64; 366]));
        }
        Ok(data)
    });
    let ok = max_ok.data(ctx(), None).await.unwrap();
    assert_eq!(ok.labels.len(), 366);
    assert_eq!(ok.series.len(), 8);

    // 367 labels fail with 500.
    let too_many_labels = ChartWidget::<Staff>::make("too-many-labels", "Quá nhãn").load(|_| async {
        let labels: Vec<String> = (0..367).map(|i| format!("d{i}")).collect();
        Ok(ChartData::new(labels).series(ChartSeries::new("S", vec![1_i64; 367])))
    });
    let err = too_many_labels.data(ctx(), None).await.unwrap_err();
    assert_eq!(err.status().as_u16(), 500);

    // 9 series fail with 500.
    let too_many_series = ChartWidget::<Staff>::make("too-many-series", "Quá chuỗi").load(|_| async {
        let mut data = ChartData::new(["01/12"]);
        for s in 0..9 {
            data = data.series(ChartSeries::new(format!("S{s}"), [1_i64]));
        }
        Ok(data)
    });
    let err = too_many_series.data(ctx(), None).await.unwrap_err();
    assert_eq!(err.status().as_u16(), 500);

    // Mismatched series length fails with 500.
    let mismatched = ChartWidget::<Staff>::make("mismatch", "Lệch độ dài")
        .load(|_| async { Ok(ChartData::new(["01/12", "02/12"]).series(ChartSeries::new("S", [10_i64]))) });
    let err = mismatched.data(ctx(), None).await.unwrap_err();
    assert_eq!(err.status().as_u16(), 500);

    // NaN / +Inf / -Inf fail with 500.
    for bad in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
        let non_finite = ChartWidget::<Staff>::make("bad-num", "Số không hữu hạn").load(move |_| async move {
            Ok(ChartData::new(["01/12", "02/12"]).series(ChartSeries::new("S", [1.0_f64, bad])))
        });
        let err = non_finite.data(ctx(), None).await.unwrap_err();
        assert_eq!(err.status().as_u16(), 500);
    }

    // area_hero rejects more than 1 series.
    let hero_two = ChartWidget::<Staff>::make("hero", "Hero").area_hero().load(|_| async {
        Ok(ChartData::new(["01/12"])
            .series(ChartSeries::new("A", [1_i64]))
            .series(ChartSeries::new("B", [2_i64])))
    });
    let err = hero_two.data(ctx(), None).await.unwrap_err();
    assert_eq!(err.status().as_u16(), 500);

    // Empty series name fails with 500.
    let empty_name = ChartWidget::<Staff>::make("empty-name", "Tên rỗng")
        .load(|_| async { Ok(ChartData::new(["01/12"]).series(ChartSeries::new("  ", [1_i64]))) });
    let err = empty_name.data(ctx(), None).await.unwrap_err();
    assert_eq!(err.status().as_u16(), 500);
}
