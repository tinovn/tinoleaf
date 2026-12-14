//! Reverse-proxy behavior in production: only `127.0.0.1` is trusted as a proxy, so login rate
//! limits count the visitor's real IP from `X-Forwarded-For` when proxied by local nginx, spoofed
//! `X-Forwarded-*` headers from other peers are ignored, and `X-Forwarded-Proto: https` enables
//! HTTPS URLs and Secure/SameSite=Lax cookies.

mod support;

use laravel::Application;
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use serde_json::json;
use support::admin;

fn https_testing_app() -> Application {
    app::testing::configure()
        .with_envs([
            ("APP_NAME", "Shop"),
            ("APP_URL", "https://rust.tinoleaf.tino.page"),
            ("SESSION_SECURE_COOKIE", "true"),
            ("SESSION_SAME_SITE", "lax"),
        ])
        .create()
}

fn production_app() -> Application {
    app::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_envs([
            ("APP_NAME", "Shop"),
            ("APP_ENV", "production"),
            ("APP_DEBUG", "false"),
            ("APP_URL", "https://rust.tinoleaf.tino.page"),
            ("CACHE_STORE", "memory"),
            ("SESSION_DRIVER", "memory"),
            ("SESSION_SECURE_COOKIE", "true"),
            ("SESSION_SAME_SITE", "lax"),
            ("OTEL_SDK_DISABLED", "true"),
        ])
        .create()
}

fn assert_secure_lax_cookies(response: &TestResponse) {
    let cookies: Vec<&str> = response
        .headers()
        .get_all("set-cookie")
        .iter()
        .filter_map(|v| v.to_str().ok())
        .collect();
    assert!(
        cookies.iter().any(|c| c.starts_with("shop_session=")),
        "expected shop_session cookie in {cookies:?}"
    );
    assert!(
        cookies.iter().any(|c| c.starts_with("XSRF-TOKEN=")),
        "expected XSRF-TOKEN cookie in {cookies:?}"
    );
    for cookie in &cookies {
        let lower = cookie.to_ascii_lowercase();
        assert!(lower.contains("secure"), "cookie missing Secure: {cookie}");
        assert!(lower.contains("samesite=lax"), "cookie missing SameSite=Lax: {cookie}");
    }
}

#[laravel::test]
async fn login_counters_use_forwarded_ip_from_trusted_local_proxy(app: Application) {
    let admin = admin().await;

    // Five failed logins from visitor 203.0.113.7 through trusted local proxy 127.0.0.1 hit the
    // account-and-IP limit (5 / 15 min) for 203.0.113.7.
    for _ in 0..5 {
        app.post("/admin/_login")
            .with_ip([127, 0, 0, 1])
            .header("x-forwarded-for", "203.0.113.7")
            .json(json!({ "email": admin.email, "password": "wrong password" }))
            .await
            .assert_status(422);
    }
    app.post("/admin/_login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "203.0.113.7")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await
        .assert_status(429)
        .assert_header_present("retry-after")
        .assert_guest();

    // Another visitor behind the same 127.0.0.1 proxy is NOT locked out.
    app.post("/admin/_login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "198.51.100.9")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await
        .assert_status(204)
        .assert_authenticated_as(&admin);

    // The per-IP limit (20 / 15 min) also tracks the forwarded visitor IP rather than 127.0.0.1.
    for i in 0..20 {
        app.post("/admin/_login")
            .with_ip([127, 0, 0, 1])
            .header("x-forwarded-for", "203.0.113.20")
            .json(json!({ "email": format!("guest{i}@example.com"), "password": "wrong" }))
            .await
            .assert_status(422);
    }
    app.post("/admin/_login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "203.0.113.20")
        .json(json!({ "email": "guest20@example.com", "password": "wrong" }))
        .await
        .assert_status(429);
    app.post("/admin/_login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "203.0.113.21")
        .json(json!({ "email": "guest20@example.com", "password": "wrong" }))
        .await
        .assert_status(422);
}

#[laravel::test]
async fn spoofed_forwarded_for_from_untrusted_peer_is_ignored(app: Application) {
    let admin = admin().await;

    // A direct client at 198.51.100.50 rotates spoofed X-Forwarded-For values; because it is not
    // 127.0.0.1, the proxy headers are stripped and all attempts count against 198.51.100.50.
    for i in 1..=5u8 {
        app.post("/admin/_login")
            .with_ip([198, 51, 100, 50])
            .header("x-forwarded-for", format!("203.0.113.{i}"))
            .json(json!({ "email": admin.email, "password": "wrong password" }))
            .await
            .assert_status(422);
    }
    app.post("/admin/_login")
        .with_ip([198, 51, 100, 50])
        .header("x-forwarded-for", "203.0.113.99")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await
        .assert_status(429)
        .assert_guest();

    // The spoofed address 203.0.113.1 was never charged when arriving from the real proxy.
    app.post("/admin/_login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "203.0.113.1")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await
        .assert_status(204)
        .assert_authenticated_as(&admin);
}

#[laravel::test(app = https_testing_app)]
async fn trusted_proxy_handles_https_urls_cookies_and_csrf(app: Application) {
    let admin = admin().await;

    // Local nginx sends plain HTTP to 127.0.0.1 with X-Forwarded-Proto: https.
    let login_page = app
        .get("http://rust.tinoleaf.tino.page/admin/login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "203.0.113.7")
        .header("x-forwarded-proto", "https")
        .await;
    login_page.assert_ok();
    assert_secure_lax_cookies(&login_page);

    // Pagination URLs generated behind the trusted proxy use https:// from X-Forwarded-Proto.
    let rows = app
        .get("http://rust.tinoleaf.tino.page/admin/_rows/products")
        .with_ip([127, 0, 0, 1])
        .header("accept", "application/json")
        .header("x-forwarded-for", "203.0.113.7")
        .header("x-forwarded-proto", "https")
        .acting_as(&admin)
        .await;
    rows.assert_ok();
    let first_page = rows.json()["first_page_url"].as_str().unwrap_or_default().to_owned();
    assert!(
        first_page.starts_with("https://rust.tinoleaf.tino.page/admin/_rows/products"),
        "expected https pagination URL, got {first_page}"
    );

    // An untrusted peer's X-Forwarded-Proto: https is stripped, keeping http://.
    let untrusted_rows = app
        .get("http://rust.tinoleaf.tino.page/admin/_rows/products")
        .with_ip([198, 51, 100, 50])
        .header("accept", "application/json")
        .header("x-forwarded-proto", "https")
        .acting_as(&admin)
        .await;
    untrusted_rows.assert_ok();
    let untrusted_first = untrusted_rows.json()["first_page_url"]
        .as_str()
        .unwrap_or_default()
        .to_owned();
    assert!(
        untrusted_first.starts_with("http://rust.tinoleaf.tino.page/admin/_rows/products"),
        "expected untrusted X-Forwarded-Proto to be stripped, got {untrusted_first}"
    );

    // Cross-site request without CSRF token is rejected with 403 + X-CSRF-Error.
    app.post("http://rust.tinoleaf.tino.page/admin/_login")
        .with_ip([127, 0, 0, 1])
        .header("sec-fetch-site", "cross-site")
        .header("x-forwarded-for", "203.0.113.7")
        .header("x-forwarded-proto", "https")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await
        .assert_status(403)
        .assert_header("x-csrf-error", "token-mismatch");
}

#[laravel::test(app = production_app)]
async fn production_mode_enforces_trusted_hosts_and_secure_cookies(app: Application) {
    let ok = app
        .get("http://rust.tinoleaf.tino.page/admin/login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "203.0.113.7")
        .header("x-forwarded-proto", "https")
        .await;
    ok.assert_ok();
    assert_secure_lax_cookies(&ok);

    // TrustHosts in production rejects an untrusted Host header.
    app.get("http://evil.example/admin/login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-proto", "https")
        .await
        .assert_status(400);
}
