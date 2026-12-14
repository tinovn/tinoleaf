use laravel::testing::prelude::*;

#[laravel::test]
async fn the_admin_panel_boots_and_asks_for_a_sign_in(app: Application) {
    app.get("{{path}}/_me")
        .header("accept", "application/json")
        .await
        .assert_status(401);
}
