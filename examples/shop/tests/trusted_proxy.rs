//! Reverse-proxy and subpath behavior in production (`https://tinoleaf.tino.page/rust/admin`):
//! only `127.0.0.1` is trusted as a proxy, login rate limits count the visitor's real IP from
//! `X-Forwarded-For`, spoofed `X-Forwarded-*` headers from other peers are ignored, the HTML shell
//! emits `/rust/vendor/tinoleaf/...` while the app still serves `/vendor/tinoleaf/...`, cookies
//! carry `Path=/rust`, `Secure`, `SameSite=Lax` and `tinoleaf_rust_session`, and `X-Forwarded-Proto: https`
//! drives HTTPS pagination URLs and CSRF checks.

mod support;

use laravel::Application;
use laravel::testing::TestResponse;
use laravel::testing::prelude::*;
use serde_json::{Value, json};
use support::admin;

fn subpath_testing_app() -> Application {
    app::testing::configure()
        .with_envs([
            ("APP_NAME", "Shop"),
            ("APP_URL", "https://tinoleaf.tino.page"),
            ("ADMIN_PATH", "/rust/admin"),
            ("ASSET_PREFIX", "/rust"),
            ("SESSION_PATH", "/rust"),
            ("SESSION_COOKIE", "tinoleaf_rust_session"),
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
            ("APP_URL", "https://tinoleaf.tino.page"),
            ("ADMIN_PATH", "/rust/admin"),
            ("ASSET_PREFIX", "/rust"),
            ("SESSION_PATH", "/rust"),
            ("SESSION_COOKIE", "tinoleaf_rust_session"),
            ("SESSION_SECURE_COOKIE", "true"),
            ("SESSION_SAME_SITE", "lax"),
            ("CACHE_STORE", "memory"),
            ("SESSION_DRIVER", "memory"),
            ("OTEL_SDK_DISABLED", "true"),
        ])
        .create()
}

fn boot_of(html: &str) -> Value {
    let start = html.find("data-boot=\"").expect("data-boot") + "data-boot=\"".len();
    let end = start + html[start..].find('"').expect("end of data-boot");
    let raw = html[start..end]
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&");
    serde_json::from_str(&raw).expect("data-boot is JSON")
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%'
            && i + 2 < bytes.len()
            && let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3])
            && let Ok(byte) = u8::from_str_radix(hex, 16)
        {
            out.push(byte);
            i += 3;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8(out).expect("valid UTF-8 cookie value")
}

fn assert_subpath_cookies(response: &TestResponse, expected_session_cookie: &str, expected_path: &str) {
    let cookies: Vec<&str> = response
        .headers()
        .get_all("set-cookie")
        .iter()
        .filter_map(|v| v.to_str().ok())
        .collect();
    let session_prefix = format!("{expected_session_cookie}=");
    assert!(
        cookies.iter().any(|c| c.starts_with(&session_prefix)),
        "expected {expected_session_cookie} cookie in {cookies:?}"
    );
    assert!(
        cookies.iter().any(|c| c.starts_with("XSRF-TOKEN=")),
        "expected XSRF-TOKEN cookie in {cookies:?}"
    );
    for cookie in &cookies {
        // The cookie of a known browser goes to the panel alone, not to the rest of the app.
        let expected_path = match cookie.starts_with("tinoleaf_admin_known=") {
            true => format!("{expected_path}/admin"),
            false => expected_path.to_owned(),
        };
        let expected_path_attr = format!("path={expected_path}");
        let attrs: Vec<String> = cookie
            .split(';')
            .skip(1)
            .map(|a| a.trim().to_ascii_lowercase())
            .collect();
        assert!(attrs.iter().any(|a| a == "secure"), "cookie missing Secure: {cookie}");
        assert!(
            attrs.iter().any(|a| a == "samesite=lax"),
            "cookie missing SameSite=Lax: {cookie}"
        );
        assert!(
            attrs.iter().any(|a| a == &expected_path_attr),
            "cookie missing Path={expected_path}: {cookie}"
        );
    }
}

#[laravel::test(app = subpath_testing_app)]
async fn login_counters_use_forwarded_ip_from_trusted_local_proxy(app: Application) {
    let admin = admin().await;

    // Five failed logins from visitor 203.0.113.7 through trusted local proxy 127.0.0.1 hit the
    // account-and-IP limit (5 / 15 min) for 203.0.113.7.
    for _ in 0..5 {
        app.post("http://tinoleaf.tino.page/rust/admin/_login")
            .with_ip([127, 0, 0, 1])
            .header("x-forwarded-for", "203.0.113.7")
            .header("x-forwarded-proto", "https")
            .json(json!({ "email": admin.email, "password": "wrong password" }))
            .await
            .assert_status(422);
    }
    app.post("http://tinoleaf.tino.page/rust/admin/_login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "203.0.113.7")
        .header("x-forwarded-proto", "https")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await
        .assert_status(429)
        .assert_header_present("retry-after")
        .assert_guest();

    // Another visitor behind the same 127.0.0.1 proxy is NOT locked out.
    app.post("http://tinoleaf.tino.page/rust/admin/_login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "198.51.100.9")
        .header("x-forwarded-proto", "https")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await
        .assert_status(204)
        .assert_authenticated_as(&admin);

    // The per-IP limit (20 / 15 min) also tracks the forwarded visitor IP rather than 127.0.0.1.
    for i in 0..20 {
        app.post("http://tinoleaf.tino.page/rust/admin/_login")
            .with_ip([127, 0, 0, 1])
            .header("x-forwarded-for", "203.0.113.20")
            .header("x-forwarded-proto", "https")
            .json(json!({ "email": format!("guest{i}@example.com"), "password": "wrong" }))
            .await
            .assert_status(422);
    }
    app.post("http://tinoleaf.tino.page/rust/admin/_login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "203.0.113.20")
        .header("x-forwarded-proto", "https")
        .json(json!({ "email": "guest20@example.com", "password": "wrong" }))
        .await
        .assert_status(429);
    app.post("http://tinoleaf.tino.page/rust/admin/_login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "203.0.113.21")
        .header("x-forwarded-proto", "https")
        .json(json!({ "email": "guest20@example.com", "password": "wrong" }))
        .await
        .assert_status(422);
}

#[laravel::test(app = subpath_testing_app)]
async fn spoofed_forwarded_for_from_untrusted_peer_is_ignored(app: Application) {
    let admin = admin().await;

    // A direct client at 198.51.100.50 rotates spoofed X-Forwarded-For values; because it is not
    // 127.0.0.1, the proxy headers are stripped and all attempts count against 198.51.100.50.
    for i in 1..=5u8 {
        app.post("http://tinoleaf.tino.page/rust/admin/_login")
            .with_ip([198, 51, 100, 50])
            .header("x-forwarded-for", format!("203.0.113.{i}"))
            .json(json!({ "email": admin.email, "password": "wrong password" }))
            .await
            .assert_status(422);
    }
    app.post("http://tinoleaf.tino.page/rust/admin/_login")
        .with_ip([198, 51, 100, 50])
        .header("x-forwarded-for", "203.0.113.99")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await
        .assert_status(429)
        .assert_guest();

    // The spoofed address 203.0.113.1 was never charged when arriving from the real proxy.
    app.post("http://tinoleaf.tino.page/rust/admin/_login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "203.0.113.1")
        .header("x-forwarded-proto", "https")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await
        .assert_status(204)
        .assert_authenticated_as(&admin);
}

#[laravel::test(app = subpath_testing_app)]
async fn subpath_proxy_handles_shell_cookies_csrf_pagination_and_assets(app: Application) {
    let admin = admin().await;

    // Local nginx sends plain HTTP to 127.0.0.1 with X-Forwarded-Proto: https and Host: tinoleaf.tino.page.
    let login_page = app
        .get("http://tinoleaf.tino.page/rust/admin/login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "203.0.113.7")
        .header("x-forwarded-proto", "https")
        .await;
    login_page
        .assert_ok()
        .assert_see(r#"href="/rust/vendor/tinoleaf/tinoleaf.css?id="#)
        .assert_see(r#"src="/rust/vendor/tinoleaf/tinoleaf.js?id="#);
    assert_eq!(boot_of(&login_page.text())["panel"]["path"], "/rust/admin");
    assert_subpath_cookies(&login_page, "tinoleaf_rust_session", "/rust");

    // Cross-site request without CSRF token is rejected with 403 + X-CSRF-Error.
    app.post("http://tinoleaf.tino.page/rust/admin/_login")
        .with_ip([127, 0, 0, 1])
        .with_cookies_from(&login_page)
        .header("sec-fetch-site", "cross-site")
        .header("x-forwarded-for", "203.0.113.7")
        .header("x-forwarded-proto", "https")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await
        .assert_status(403)
        .assert_header("x-csrf-error", "token-mismatch");

    // Signing in with the XSRF-TOKEN cookie echoed into X-XSRF-TOKEN succeeds and sets subpath cookies.
    let xsrf = percent_decode(&login_page.cookie("XSRF-TOKEN").expect("XSRF-TOKEN cookie"));
    let signed_in = app
        .post("http://tinoleaf.tino.page/rust/admin/_login")
        .with_ip([127, 0, 0, 1])
        .with_cookies_from(&login_page)
        .header("x-xsrf-token", &xsrf)
        .header("x-forwarded-for", "203.0.113.7")
        .header("x-forwarded-proto", "https")
        .json(json!({ "email": admin.email, "password": "password" }))
        .await;
    signed_in.assert_status(204).assert_authenticated_as(&admin);
    assert_subpath_cookies(&signed_in, "tinoleaf_rust_session", "/rust");

    // The authenticated session cookie works on /rust/admin/_me and /rust/admin/_rows/products.
    app.get("http://tinoleaf.tino.page/rust/admin/_me")
        .with_ip([127, 0, 0, 1])
        .with_cookies_from(&signed_in)
        .header("accept", "application/json")
        .header("x-forwarded-for", "203.0.113.7")
        .header("x-forwarded-proto", "https")
        .await
        .assert_ok()
        .assert_json_path("email", &admin.email);

    // Pagination URLs generated behind the trusted proxy use https:// and the /rust/admin subpath.
    let rows = app
        .get("http://tinoleaf.tino.page/rust/admin/_rows/products")
        .with_ip([127, 0, 0, 1])
        .with_cookies_from(&signed_in)
        .header("accept", "application/json")
        .header("x-forwarded-for", "203.0.113.7")
        .header("x-forwarded-proto", "https")
        .await;
    rows.assert_ok();
    let first_page = rows.json()["first_page_url"].as_str().unwrap_or_default().to_owned();
    assert!(
        first_page.starts_with("https://tinoleaf.tino.page/rust/admin/_rows/products"),
        "expected https subpath pagination URL, got {first_page}"
    );

    // An untrusted peer's X-Forwarded-Proto: https is stripped, keeping http://.
    let untrusted_rows = app
        .get("http://tinoleaf.tino.page/rust/admin/_rows/products")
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
        untrusted_first.starts_with("http://tinoleaf.tino.page/rust/admin/_rows/products"),
        "expected untrusted X-Forwarded-Proto to be stripped, got {untrusted_first}"
    );

    // The app still serves the renderer bundle at its root /vendor/tinoleaf/ (nginx strips /rust).
    app.get("http://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-proto", "https")
        .await
        .assert_ok()
        .assert_header_contains("content-type", "javascript");

    // The welcome route stays at /.
    app.get("http://tinoleaf.tino.page/")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-proto", "https")
        .await
        .assert_ok();
}

#[laravel::test(app = production_app)]
async fn production_mode_enforces_trusted_hosts_and_subpath_shell(app: Application) {
    let ok = app
        .get("http://tinoleaf.tino.page/rust/admin/login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-for", "203.0.113.7")
        .header("x-forwarded-proto", "https")
        .await;
    ok.assert_ok()
        .assert_see(r#"href="/rust/vendor/tinoleaf/tinoleaf.css?id="#)
        .assert_see(r#"src="/rust/vendor/tinoleaf/tinoleaf.js?id="#);
    assert_eq!(boot_of(&ok.text())["panel"]["path"], "/rust/admin");
    assert_subpath_cookies(&ok, "tinoleaf_rust_session", "/rust");

    // TrustHosts in production rejects an untrusted Host header.
    app.get("http://evil.example/rust/admin/login")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-proto", "https")
        .await
        .assert_status(400);

    app.get("http://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js")
        .with_ip([127, 0, 0, 1])
        .header("x-forwarded-proto", "https")
        .await
        .assert_ok();
}
