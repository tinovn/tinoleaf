use laravel::auth::Authenticatable;
use laravel::container::Inject;
use laravel::http::Request;
use laravel::view::Html;

use crate::panel::Panel;
use crate::schema::{Boot, Locale};

/// `GET {path}` and `GET {path}/…`: the HTML page the renderer starts from. No inline script or style,
/// so it runs under the panel's CSP; `data-boot` carries what the login page needs. Paths whose first
/// segment starts with `_` belong to the JSON API and answer 404 here.
pub(crate) async fn show<U: Authenticatable>(panel: Inject<Panel<U>>, request: Request) -> laravel::Result<Html> {
    let rest = request.path().strip_prefix(panel.path.as_str()).unwrap_or_default();
    if rest.trim_start_matches('/').starts_with('_') {
        return Err(laravel::abort_with(404, "Not Found"));
    }
    let boot = serde_json::to_string(&Boot {
        schema: crate::SCHEMA_VERSION,
        panel: panel.info(),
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
        css = escape(&laravel::url::vendor_asset("tinoleaf", "tinoleaf.css")),
        js = escape(&laravel::url::vendor_asset("tinoleaf", "tinoleaf.js")),
        boot = escape(&boot),
    )))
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
    use super::escape;

    #[test]
    fn escapes_markup_and_quotes() {
        assert_eq!(escape(r#"<b a="1">&'"#), "&lt;b a=&quot;1&quot;&gt;&amp;&#39;");
        assert_eq!(escape("Tiệm bánh Lá"), "Tiệm bánh Lá");
    }
}
