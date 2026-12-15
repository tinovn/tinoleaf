//! `GET {path}/_widgets/{id}?range=` for a `ChartWidget` (`schema/v1/http-contract.md` §4): permission
//! before the range, a range the chart does not declare is `422`, bad data is `500` for that widget only.

mod common;

use common::{User, assert_schema, can_use_panel, user};
use laravel::testing::prelude::*;
use serde_json::json;
use tinoleaf::prelude::*;

fn is_admin(user: &User) -> bool {
    user.role == "admin"
}

fn app() -> Application {
    let provider =
        tinoleaf::TinoleafServiceProvider::<common::TestRenderer>::new().panel(|| {
            Panel::make("admin")
                .path("/admin")
                .brand("Tiệm bánh")
                .access(can_use_panel)
                .resource::<common::CategoryResource>()
                .widget(
                    ChartWidget::make("doanh-thu", "Doanh thu theo ngày")
                        .bar()
                        .money("VND")
                        .ranges([("7d", "7 ngày"), ("30d", "30 ngày")])
                        .default_range("7d")
                        .can_view(is_admin)
                        .load(|ctx| async move {
                            let range = ctx.range().unwrap_or("none").to_owned();
                            Ok(ChartData::new(["01/12", "02/12"])
                                .summary(format!("{}:{range}", ctx.timezone()))
                                .series(ChartSeries::new("Doanh thu", [100_000_i64, 250_000_i64])))
                        }),
                )
                .widget(ChartWidget::make("hong", "Biểu đồ hỏng").line().load(|_| async {
                    Ok(ChartData::new(["01/12", "02/12"]).series(ChartSeries::new("Đơn", [1_i64])))
                }))
                .widget(StatsWidget::make("tong-quan").stat(Stat::number("Đơn", |_| async { Ok(StatValue::new(3)) })))
        });
    common::configure_with(provider).create()
}

async fn widget(app: &Application, user: &User, url: &str) -> laravel::testing::TestResponse {
    app.get(format!("/admin/_widgets/{url}"))
        .header("accept", "application/json")
        .acting_as(user)
        .await
}

#[laravel::test(app = app)]
async fn a_chart_reads_its_default_or_the_asked_range(app: Application) {
    let admin = user("admin").await;
    let data = widget(&app, &admin, "doanh-thu").await.assert_ok().json();
    assert_schema("ChartWidgetData", &data);
    assert_eq!(data["summary"], "Asia/Ho_Chi_Minh:7d");
    assert_eq!(data["series"][0]["values"], json!([100_000, 250_000]));
    let month = widget(&app, &admin, "doanh-thu?range=30d").await.assert_ok().json();
    assert_eq!(month["summary"], "Asia/Ho_Chi_Minh:30d");
    let blank = widget(&app, &admin, "doanh-thu?range=").await.assert_ok().json();
    assert_eq!(blank["summary"], "Asia/Ho_Chi_Minh:7d");
}

#[laravel::test(app = app)]
async fn an_unknown_range_is_422(app: Application) {
    let admin = user("admin").await;
    let response = widget(&app, &admin, "doanh-thu?range=1y").await;
    response.assert_status(422);
    assert_schema("ValidationError", &response.json());
    assert!(response.json()["errors"]["range"].is_array());
    // A widget that is not a chart has no range.
    widget(&app, &admin, "tong-quan?range=7d").await.assert_status(422);
}

#[laravel::test(app = app)]
async fn permission_comes_before_the_range(app: Application) {
    let viewer = user("viewer").await;
    widget(&app, &viewer, "doanh-thu?range=1y").await.assert_status(403);
    widget(&app, &viewer, "doanh-thu").await.assert_status(403);
}

#[laravel::test(app = app)]
async fn bad_chart_data_is_500_for_that_widget_only(app: Application) {
    let admin = user("admin").await;
    let response = widget(&app, &admin, "hong").await;
    response.assert_status(500);
    assert_eq!(response.json(), json!({ "message": "The widget could not be loaded." }));
    widget(&app, &admin, "tong-quan").await.assert_ok();
}
