//! The dashboard numbers: this month against the same days of last month, in the panel's timezone
//! (Asia/Ho_Chi_Minh).

mod support;

use std::sync::Arc;

use app::admin::dashboard;
use app::models::{Order, OrderStatus, Product};
use laravel::model::create;
use laravel::testing::prelude::*;
use laravel::time::Timestamp;
use laravel::time::civil;
use serde_json::Value;
use support::{admin, assert_schema, category};
use tinoleaf::WidgetContext;

/// A time on the panel's clock.
fn vn(month: i8, day: i8, hour: i8, minute: i8) -> Timestamp {
    civil::date(2026, month, day)
        .at(hour, minute, 0, 0)
        .in_tz("Asia/Ho_Chi_Minh")
        .unwrap()
        .timestamp()
}

async fn order(code: &str, total: i64, status: OrderStatus, placed_at: Timestamp) {
    create!(Order {
        code,
        customer_id: None::<u64>,
        items_count: 1u32,
        total,
        status,
        placed_at,
    })
    .await
    .unwrap();
}

#[laravel::test]
async fn the_numbers_compare_this_month_with_the_last(app: Application) {
    app.travel_to(vn(12, 15, 10, 0));
    // Default dashboard period is 30d: [Nov 16, Dec 16), previous 30d: [Oct 17, Nov 16).
    // 00:30 on 1 December in Vietnam is still November in UTC: it counts for the current window.
    order("1001", 200_000, OrderStatus::New, vn(12, 1, 0, 30)).await;
    order("1002", 500_000, OrderStatus::Paid, vn(12, 3, 10, 0)).await;
    order("1003", 300_000, OrderStatus::Cancel, vn(12, 5, 9, 0)).await;
    // Previous 30d window [Oct 17, Nov 16).
    order("1004", 350_000, OrderStatus::Paid, vn(11, 10, 15, 0)).await;
    order("1005", 100_000, OrderStatus::Refund, vn(11, 1, 0, 10)).await;
    // Older than previous 30d: must be ignored.
    order("1006", 900_000, OrderStatus::Paid, vn(10, 10, 9, 0)).await;
    let cakes = category("Bánh kem", "banh-kem").await;
    for (sku, stock) in [("BK-1", 3), ("BK-2", 0), ("BK-3", 10)] {
        create!(Product {
            category: &cakes,
            name: sku,
            sku,
            price: 100_000i64,
            stock,
        })
        .await
        .unwrap();
    }

    let boss = admin().await;
    let response = app
        .get("/admin/_widgets/so-lieu")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    response.assert_status(200);
    assert_schema("StatsData", &response);
    let stats = response.json()["stats"].as_array().unwrap().clone();
    let stat = |label: &str| -> Value { stats.iter().find(|stat| stat["label"] == label).unwrap().clone() };

    // Cancelled and refunded orders bring no revenue: 200 000 + 500 000 against 350 000.
    let revenue = stat("Doanh thu");
    assert_eq!(revenue["value"], 700_000);
    assert_eq!(revenue["badge"]["label"], "+100,0%");
    assert_eq!(revenue["badge"]["color"], "success");
    assert_eq!(revenue["previous_value"], "350.000 đ");
    let rev_spark = revenue["sparkline"].as_array().unwrap();
    assert_eq!(rev_spark.len(), 30);
    assert_eq!(rev_spark.iter().map(|v| v.as_i64().unwrap()).sum::<i64>(), 700_000);

    let orders = stat("Đơn hàng");
    assert_eq!(orders["value"], 3);
    assert_eq!(orders["badge"]["label"], "+50,0%");
    assert_eq!(orders["description"], "1 chờ xử lý");
    assert_eq!(orders["previous_value"], "2");
    assert!(orders.get("sparkline").is_none());

    let avg = stat("Giá trị đơn trung bình");
    assert_eq!(avg["value"], 350_000);
    assert_eq!(avg["badge"]["label"], "0,0%");
    assert_eq!(avg["badge"]["color"], "neutral");
    assert_eq!(avg["previous_value"], "350.000 đ");
    let avg_spark: Vec<i64> = avg["sparkline"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_i64().unwrap())
        .collect();
    assert_eq!(avg_spark, [200_000, 500_000]);

    let low = stat("Sắp hết hàng");
    assert_eq!(low["value"], 2);
    assert_eq!(low["description"], "1 hết hẳn");
    assert_eq!(low["badge"]["label"], "Cần nhập");

    // Switching compare=0 omits previous_value and trend badge; period=7d narrows to [Dec 9, Dec 16).
    let seven = app
        .get("/admin/_widgets/so-lieu?period=7d&compare=0")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    seven.assert_status(200);
    assert_schema("StatsData", &seven);
    let seven_rev = seven.json()["stats"][0].clone();
    assert_eq!(seven_rev["value"], 0);
    assert!(seven_rev.get("previous_value").is_none());
    assert!(seven_rev.get("badge").is_none());

    // Today (1 day) omits sparkline (< 2 points); quarter (> 60 days) downsamples to <= 60 points.
    let today = app
        .get("/admin/_widgets/so-lieu?period=today&compare=0")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    today.assert_status(200);
    assert_schema("StatsData", &today);
    assert!(today.json()["stats"][0].get("sparkline").is_none());
    assert!(today.json()["stats"][1].get("sparkline").is_none());
    assert!(today.json()["stats"][2].get("sparkline").is_none());

    let quarter = app
        .get("/admin/_widgets/so-lieu?period=quarter&compare=0")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    quarter.assert_status(200);
    assert_schema("StatsData", &quarter);
    let quarter_spark = quarter.json()["stats"][0]["sparkline"].as_array().unwrap().clone();
    assert!((2..=60).contains(&quarter_spark.len()));
    assert!(quarter.json()["stats"][1].get("sparkline").is_none());
    let quarter_avg_spark: Vec<i64> = quarter.json()["stats"][2]["sparkline"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_i64().unwrap())
        .collect();
    assert_eq!(quarter_avg_spark, [900_000, 350_000, 200_000, 500_000]);

    // Invalid period returns 422.
    let bad = app
        .get("/admin/_widgets/so-lieu?period=999d")
        .header("accept", "application/json")
        .acting_as(&boss)
        .await;
    bad.assert_status(422);
}

#[laravel::test]
async fn the_latest_orders_come_first(app: Application) {
    app.travel_to(vn(12, 15, 10, 0));
    for (code, day) in [
        ("1001", 1),
        ("1002", 2),
        ("1003", 3),
        ("1004", 4),
        ("1005", 5),
        ("1006", 6),
    ] {
        order(code, 100_000, OrderStatus::Paid, vn(12, day, 9, 0)).await;
    }

    let response = app
        .get("/admin/_widgets/don-moi")
        .header("accept", "application/json")
        .acting_as(&admin().await)
        .await;
    response.assert_status(200);
    assert_schema("TableWidgetData", &response);
    let codes: Vec<String> = response.json()["data"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["code"].as_str().unwrap().to_owned())
        .collect();
    assert_eq!(codes, ["1006", "1005", "1004", "1003", "1002"]);
}

#[laravel::test]
async fn the_menu_counts_waiting_orders(app: Application) {
    order("1001", 100_000, OrderStatus::New, vn(12, 1, 9, 0)).await;
    order("1002", 100_000, OrderStatus::New, vn(12, 2, 9, 0)).await;
    order("1003", 100_000, OrderStatus::Paid, vn(12, 3, 9, 0)).await;

    let response = app
        .get("/admin/_schema?page=")
        .header("accept", "application/json")
        .acting_as(&admin().await)
        .await;
    response.assert_status(200);
    assert_schema("Page", &response);
    let menu: Vec<(String, Vec<(String, Value)>)> = response.json()["navigation"]
        .as_array()
        .unwrap()
        .iter()
        .map(|group| {
            let items = group["items"].as_array().unwrap().iter();
            let items = items.map(|item| (item["page"].as_str().unwrap().to_owned(), item["badge"].clone()));
            (group["label"].as_str().unwrap_or("").to_owned(), items.collect())
        })
        .collect();
    let groups: Vec<&str> = menu.iter().map(|(label, _)| label.as_str()).collect();
    assert_eq!(groups, ["", "Bán hàng", "Hàng hoá", ""], "{groups:?}");
    let sales = &menu.iter().find(|(label, _)| label == "Bán hàng").unwrap().1;
    assert_eq!(sales[0], ("orders".to_owned(), Value::from(2)));
    assert_eq!(sales[1], ("customers".to_owned(), Value::Null));
    assert_eq!(menu[3].1, vec![("cai-dat".to_owned(), Value::Null)]);
}

#[laravel::test]
async fn the_revenue_chart_buckets_paid_orders_in_vietnam_timezone(app: Application) {
    app.travel_to(vn(12, 15, 10, 0));

    // Boundary orders around local midnight (Asia/Ho_Chi_Minh = UTC+7):
    // 23:30 on 8 Dec is before the 7d window [09/12 00:00, 16/12 00:00), but inside 14d (and previous 7d window).
    order("2001", 400_000, OrderStatus::Paid, vn(12, 8, 23, 30)).await;
    // 00:30 on 9 Dec is 17:30 UTC on 8 Dec, yet belongs to 09/12 in Vietnam time.
    order("2002", 250_000, OrderStatus::Paid, vn(12, 9, 0, 30)).await;
    // 23:30 on 14 Dec stays on 14/12.
    order("2003", 600_000, OrderStatus::Paid, vn(12, 14, 23, 30)).await;
    // 00:30 on 15 Dec is 17:30 UTC on 14 Dec, yet belongs to 15/12 in Vietnam time.
    order("2004", 350_000, OrderStatus::Paid, vn(12, 15, 0, 30)).await;
    // Unpaid / non-paid orders must never be counted in daily revenue.
    order("2005", 999_000, OrderStatus::New, vn(12, 15, 1, 0)).await;
    order("2006", 888_000, OrderStatus::Ship, vn(12, 15, 2, 0)).await;
    order("2007", 777_000, OrderStatus::Cancel, vn(12, 14, 10, 0)).await;
    order("2008", 666_000, OrderStatus::Refund, vn(12, 14, 11, 0)).await;

    let boss = Arc::new(admin().await);

    // 7d page period: [09/12, 15/12] -> 7 labels, total = 250k + 600k + 350k = 1.200.000 đ, prev 7d = 400k -> +200,0%.
    let res_7d = app
        .get("/admin/_widgets/revenue-chart?period=7d")
        .header("accept", "application/json")
        .acting_as(boss.as_ref())
        .await;
    res_7d.assert_status(200);
    assert_schema("ChartWidgetData", &res_7d);
    let body_7d = res_7d.json();
    let labels_7d: Vec<&str> = body_7d["labels"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_str().unwrap())
        .collect();
    assert_eq!(
        labels_7d,
        ["09/12", "10/12", "11/12", "12/12", "13/12", "14/12", "15/12"]
    );
    assert_eq!(body_7d["series"].as_array().unwrap().len(), 1);
    assert_eq!(body_7d["series"][0]["name"], "Doanh thu");
    let vals_7d: Vec<i64> = body_7d["series"][0]["values"]
        .as_array()
        .unwrap()
        .iter()
        .map(|n| n.as_i64().unwrap())
        .collect();
    assert_eq!(vals_7d, [250_000, 0, 0, 0, 0, 600_000, 350_000]);
    assert_eq!(body_7d["summary"].as_str(), Some("1.200.000 đ"));
    assert_eq!(body_7d["delta"].as_str(), Some("+200,0%"));

    // compare=0 omits delta.
    let res_7d_no_cmp = app
        .get("/admin/_widgets/revenue-chart?period=7d&compare=0")
        .header("accept", "application/json")
        .acting_as(boss.as_ref())
        .await;
    res_7d_no_cmp.assert_status(200);
    assert_schema("ChartWidgetData", &res_7d_no_cmp);
    assert_eq!(res_7d_no_cmp.json()["summary"].as_str(), Some("1.200.000 đ"));
    assert!(res_7d_no_cmp.json().get("delta").is_none());

    // Default dashboard period (30d) includes 08/12 (400k) as well -> total = 1.600.000 đ.
    let res_30d = app
        .get("/admin/_widgets/revenue-chart")
        .header("accept", "application/json")
        .acting_as(boss.as_ref())
        .await;
    res_30d.assert_status(200);
    assert_schema("ChartWidgetData", &res_30d);
    let body_30d = res_30d.json();
    let labels_30d: Vec<&str> = body_30d["labels"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_str().unwrap())
        .collect();
    assert_eq!(labels_30d.len(), 30);
    assert_eq!(labels_30d.first().copied(), Some("16/11"));
    assert_eq!(labels_30d.last().copied(), Some("15/12"));
    let dec8_idx = labels_30d.iter().position(|l| *l == "08/12").unwrap();
    let dec9_idx = labels_30d.iter().position(|l| *l == "09/12").unwrap();
    let dec14_idx = labels_30d.iter().position(|l| *l == "14/12").unwrap();
    let dec15_idx = labels_30d.iter().position(|l| *l == "15/12").unwrap();
    let vals_30d = body_30d["series"][0]["values"].as_array().unwrap();
    assert_eq!(vals_30d[dec8_idx].as_i64(), Some(400_000));
    assert_eq!(vals_30d[dec9_idx].as_i64(), Some(250_000));
    assert_eq!(vals_30d[dec14_idx].as_i64(), Some(600_000));
    assert_eq!(vals_30d[dec15_idx].as_i64(), Some(350_000));
    assert_eq!(body_30d["summary"].as_str(), Some("1.600.000 đ"));

    // Direct call without page period falls back to 14 daily labels.
    let chart = dashboard::revenue_chart();
    let data_14d = chart
        .data(WidgetContext::new(boss.clone(), "Asia/Ho_Chi_Minh"), None)
        .await
        .unwrap();
    assert_eq!(data_14d.labels.len(), 14);
    assert_eq!(data_14d.labels.first().map(String::as_str), Some("02/12"));
    assert_eq!(data_14d.labels.last().map(String::as_str), Some("15/12"));
    assert_eq!(data_14d.summary.as_deref(), Some("1.600.000 đ"));

    // Donut widget groups orders by status in the active period.
    let donut_7d = app
        .get("/admin/_widgets/orders-by-status?period=7d")
        .header("accept", "application/json")
        .acting_as(boss.as_ref())
        .await;
    donut_7d.assert_status(200);
    assert_schema("ChartWidgetData", &donut_7d);
    let donut_body = donut_7d.json();
    assert_eq!(
        donut_body["labels"],
        serde_json::json!(["Đã thanh toán", "Đang giao", "Chờ xử lý", "Đã huỷ", "Hoàn tiền"])
    );
    assert_eq!(donut_body["series"][0]["values"], serde_json::json!([3, 1, 1, 1, 1]));
    assert_eq!(donut_body["summary"].as_str(), Some("7"));

    // Dashboard schema layout: stats, revenue-chart (main) + orders-by-status (side), don-moi, don-cho-xac-nhan.
    let schema_res = app
        .get("/admin/_schema?page=")
        .header("accept", "application/json")
        .acting_as(boss.as_ref())
        .await;
    schema_res.assert_status(200);
    assert_schema("Page", &schema_res);
    let widgets = schema_res.json()["widgets"].as_array().unwrap().clone();
    assert_eq!(widgets.len(), 5);
    assert_eq!(
        (widgets[0]["id"].as_str(), widgets[0]["span"].as_str()),
        (Some("so-lieu"), Some("full"))
    );
    assert_eq!(
        (
            widgets[1]["id"].as_str(),
            widgets[1]["type"].as_str(),
            widgets[1]["span"].as_str(),
            widgets[1]["table_view"].as_bool(),
            widgets[1]["csv_download"].as_bool(),
        ),
        (
            Some("revenue-chart"),
            Some("chart"),
            Some("main"),
            Some(true),
            Some(true)
        )
    );
    assert!(widgets[1].get("ranges").is_none());
    assert!(widgets[1].get("default_range").is_none());
    assert_eq!(
        (
            widgets[2]["id"].as_str(),
            widgets[2]["type"].as_str(),
            widgets[2]["variant"].as_str(),
            widgets[2]["span"].as_str(),
            widgets[2]["table_view"].as_bool(),
            widgets[2]["csv_download"].as_bool(),
        ),
        (
            Some("orders-by-status"),
            Some("chart"),
            Some("donut"),
            Some("side"),
            Some(true),
            Some(true)
        )
    );
    assert_eq!(
        (widgets[3]["id"].as_str(), widgets[3]["span"].as_str()),
        (Some("don-moi"), Some("full"))
    );
    assert_eq!(
        (widgets[4]["id"].as_str(), widgets[4]["span"].as_str()),
        (Some("don-cho-xac-nhan"), Some("full"))
    );
}
