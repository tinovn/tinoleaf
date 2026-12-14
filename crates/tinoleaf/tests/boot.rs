//! A panel that cannot work stops the app at boot, with a message saying how to fix it.

mod common;

use common::{TestRenderer, User, panel};
use tinoleaf::TinoleafServiceProvider;
use tinoleaf::prelude::*;

async fn boot_error(provider: TinoleafServiceProvider<TestRenderer>) -> String {
    common::configure_with(provider)
        .create()
        .boot()
        .await
        .expect_err("booting must fail")
        .to_string()
}

fn without_access() -> Panel<User> {
    Panel::make("admin")
        .resource::<common::ProductResource>()
        .resource::<common::CategoryResource>()
}

fn second_panel() -> Panel<User> {
    panel().path("/staff")
}

#[laravel::test]
async fn a_panel_without_access_does_not_boot() {
    let error = boot_error(TinoleafServiceProvider::new().panel(without_access)).await;
    assert!(error.contains("no `access(..)`"), "{error}");
}

#[test]
fn two_panels_on_one_path_do_not_start() {
    let provider = TinoleafServiceProvider::<TestRenderer>::new().panel(panel).panel(panel);
    let error = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        common::configure_with(provider).create()
    }))
    .expect_err("the router refuses the second panel's routes");
    let message = error.downcast_ref::<String>().cloned().unwrap_or_default();
    assert!(
        message.contains("`POST /admin/_login` is registered twice"),
        "{message}"
    );
}

#[laravel::test]
async fn two_panels_for_one_user_type_do_not_boot() {
    let error = boot_error(TinoleafServiceProvider::new().panel(panel).panel(second_panel)).await;
    assert!(error.contains("one panel per user type"), "{error}");
}

#[laravel::test]
async fn the_test_app_boots() {
    common::create().boot().await.expect("the test app boots");
}

#[laravel::test]
async fn a_cache_store_that_keeps_nothing_does_not_boot() {
    let error = common::configure()
        .with_envs([("CACHE_STORE", "discard")])
        .create()
        .boot()
        .await
        .expect_err("booting must fail")
        .to_string();
    assert!(error.contains("keeps nothing"), "{error}");
}
