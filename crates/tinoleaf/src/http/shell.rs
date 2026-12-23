use laravel::auth::Authenticatable;
use laravel::http::Request;
use laravel::view::Html;
use std::sync::Arc;

use crate::panel::Panel;
use crate::schema::{Boot, Locale};

/// `GET {path}` and `GET {path}/…`: the HTML page the renderer starts from. No inline script or style,
/// so it runs under the panel's CSP; `data-boot` carries what the login page needs. Paths whose first
/// segment starts with `_` belong to the JSON API and answer 404 here.
pub(crate) async fn show<U: Authenticatable>(panel: Arc<Panel<U>>, request: Request) -> laravel::Result<Html> {
    let rest = request.path().strip_prefix(panel.path.as_str()).unwrap_or_default();
    if rest.trim_start_matches('/').starts_with('_') {
        return Err(laravel::abort_with(404, "Not Found"));
    }
    let boot = serde_json::to_string(&Boot {
        schema: crate::SCHEMA_VERSION,
        panel: panel.info(),
        demo_logins: panel.demo_logins.clone(),
        password_reset: panel.password_reset.is_some(),
        external_sign_in: panel.sign_in.is_some(),
    })?;
    let lang = match panel.locale {
        Locale::Vi => "vi",
        Locale::En => "en",
    };
    Ok(Html::raw(format!(
        "<!DOCTYPE html>\n<html lang=\"{lang}\">\n<head>\n<meta charset=\"utf-8\">\n\
         <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>{title}</title>\n\
         <link rel=\"stylesheet\" href=\"{css}\">\n<script type=\"module\" src=\"{js}\"></script>\n</head>\n\
         <body><div id=\"tinoleaf\" data-boot=\"{boot}\"></div></body>\n</html>\n",
        title = escape(&panel.brand.name),
        css = escape(&asset_url(
            &panel.asset_prefix,
            &laravel::url::vendor_asset("tinoleaf", "tinoleaf.css"),
        )),
        js = escape(&asset_url(
            &panel.asset_prefix,
            &laravel::url::vendor_asset("tinoleaf", "tinoleaf.js"),
        )),
        boot = escape(&boot),
    )))
}

/// Applies `prefix` to a URL returned by `laravel::url::vendor_asset`. When `prefix` is empty the
/// framework URL is kept unchanged; otherwise the origin (if present) is stripped so the HTML shell
/// emits a root-relative path with the content-hash query intact, staying same-origin for CSP `'self'`.
fn asset_url(prefix: &str, raw: &str) -> String {
    if prefix.is_empty() {
        return raw.to_owned();
    }
    let path_and_query = match raw.find("://") {
        Some(scheme_end) => {
            let after_scheme = &raw[scheme_end + 3..];
            match after_scheme.find('/') {
                Some(slash) => &after_scheme[slash..],
                None => "/",
            }
        }
        None if raw.starts_with('/') => raw,
        None => return format!("{prefix}/{raw}"),
    };
    format!("{prefix}{path_and_query}")
}

/// Escapes text for an HTML element or a double-quoted attribute.
fn escape(text: &str) -> String {
    let mut escaped = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&#39;"),
            c => escaped.push(c),
        }
    }
    escaped
}

#[cfg(test)]
mod tests {
    use super::{asset_url, escape};

    #[test]
    fn escapes_markup_and_quotes() {
        assert_eq!(escape(r#"<b a="1">&'"#), "&lt;b a=&quot;1&quot;&gt;&amp;&#39;");
        assert_eq!(escape("Tiệm bánh Lá"), "Tiệm bánh Lá");
    }

    #[test]
    fn prefixes_vendor_asset_urls_as_root_relative_paths() {
        assert_eq!(
            asset_url("", "https://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js?id=abc123"),
            "https://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js?id=abc123"
        );
        assert_eq!(
            asset_url(
                "/rust",
                "https://tinoleaf.tino.page/vendor/tinoleaf/tinoleaf.js?id=abc123"
            ),
            "/rust/vendor/tinoleaf/tinoleaf.js?id=abc123"
        );
        assert_eq!(
            asset_url("/rust", "http://127.0.0.1:8131/vendor/tinoleaf/tinoleaf.css?id=def456"),
            "/rust/vendor/tinoleaf/tinoleaf.css?id=def456"
        );
        assert_eq!(
            asset_url("/app/rust", "/vendor/tinoleaf/tinoleaf.js?id=abc123"),
            "/app/rust/vendor/tinoleaf/tinoleaf.js?id=abc123"
        );
    }
}
