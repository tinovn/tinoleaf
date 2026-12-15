use laravel::http::{Middleware, Next, Request, Response};

/// The panel's Content Security Policy: no inline script, styles only from the bundle (plus `style`
/// attributes for runtime values), nothing from other origins, no framing.
pub(crate) const CONTENT_SECURITY_POLICY: &str = "default-src 'self'; script-src 'self'; style-src 'self'; \
     style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; \
     frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";

/// Security headers on every response under the panel's path. Prepended to the `web` group, so it also
/// covers the errors that the session, CSRF and auth layers return (spike S6), and to the global
/// middleware, so a `405` of the router has them too. Panel responses are per user, so none is stored
/// by caches.
pub(crate) struct SecurityHeaders {
    pub(crate) path: String,
}

impl Middleware for SecurityHeaders {
    async fn handle(&self, request: Request, next: Next) -> laravel::Result<Response> {
        let inside = is_under(request.path(), &self.path);
        let response = next.run(request).await;
        if !inside {
            return Ok(response);
        }
        // A file (`_uploads`, `_files`) keeps the stricter sandbox policy it was sent with.
        let policy = response
            .headers()
            .get("content-security-policy")
            .and_then(|value| value.to_str().ok())
            .filter(|value| value.contains("sandbox"))
            .unwrap_or(CONTENT_SECURITY_POLICY)
            .to_owned();
        Ok(response.with_headers([
            ("content-security-policy", policy.as_str()),
            ("x-frame-options", "DENY"),
            ("x-content-type-options", "nosniff"),
            ("referrer-policy", "same-origin"),
            ("cache-control", "no-store"),
        ]))
    }
}

/// `/admin` and `/admin/…`, not `/administrator`.
pub(crate) fn is_under(path: &str, prefix: &str) -> bool {
    path.strip_prefix(prefix)
        .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
}

#[cfg(test)]
mod tests {
    use super::is_under;

    #[test]
    fn only_the_panel_path_and_below() {
        assert!(is_under("/admin", "/admin"));
        assert!(is_under("/admin/", "/admin"));
        assert!(is_under("/admin/_me", "/admin"));
        assert!(!is_under("/administrator", "/admin"));
        assert!(!is_under("/", "/admin"));
    }
}
