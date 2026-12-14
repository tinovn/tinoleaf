//! The committed bundle as a Tinoleaf server serves it: every file of `dist/` under `/vendor/tinoleaf/`,
//! with the content type the browser needs under the panel's CSP (module script, stylesheet, font).

use laravel::testing::prelude::*;
use tinoleaf::Renderer;
use tinoleaf_react::React;

fn create() -> Application {
    Application::configure()
        .for_testing(env!("CARGO_MANIFEST_DIR"))
        .with_routing(|routing, _| {
            routing.assets("tinoleaf", React::assets());
        })
        .with_envs([
            ("APP_ENV", "testing"),
            ("CACHE_STORE", "memory"),
            ("SESSION_DRIVER", "memory"),
            ("OTEL_SDK_DISABLED", "true"),
        ])
        .create()
}

/// Files of `dist/`, as `/`-separated paths relative to it.
fn dist_files() -> Vec<String> {
    fn walk(dir: &std::path::Path, base: &std::path::Path, out: &mut Vec<String>) {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                walk(&path, base, out);
            } else {
                let relative = path.strip_prefix(base).unwrap();
                out.push(relative.to_str().unwrap().replace('\\', "/"));
            }
        }
    }
    let base = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("dist");
    let mut out = Vec::new();
    walk(&base, &base, &mut out);
    out
}

#[laravel::test(app = create)]
async fn every_file_of_dist_is_served_with_its_content_type(app: Application) {
    let files = dist_files();
    assert!(
        files.iter().any(|f| f.starts_with("fonts/") && f.ends_with(".woff2")),
        "dist/ has the fonts that tinoleaf.css loads: {files:?}"
    );
    for file in files {
        let content_type = match file.rsplit('.').next() {
            Some("js") => "javascript",
            Some("css") => "text/css",
            Some("woff2") => "font/woff2",
            _ => "text/plain",
        };
        app.get(format!("/vendor/tinoleaf/{file}"))
            .await
            .assert_ok()
            .assert_header_contains("content-type", content_type);
    }
}
