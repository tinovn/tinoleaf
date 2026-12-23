//! Safe relative link URL rule and type-erased URL resolver shared by `TextColumn` and `TextEntry`.

use std::any::Any;
use std::collections::HashSet;
use std::fmt;
use std::marker::PhantomData;
use std::sync::Arc;

/// Maximum length in Unicode scalar values for a cell or entry link URL (`schema/v1/tinoleaf.schema.json`).
pub(crate) const MAX_LINK_URL_CHARS: usize = 2048;

/// Checks whether `url` satisfies the schema v1.9 safe relative link URL rule:
/// - starts with `/`, and its second character is not `/` (rejects protocol-relative `//host`);
/// - contains no `\`, whitespace, or control characters (`U+0000..=U+001F`, `U+007F`, C1 controls);
/// - at most 2048 characters long.
pub(crate) fn is_safe_relative_url(url: &str) -> bool {
    let Some(rest) = url.strip_prefix('/') else {
        return false;
    };
    if rest.starts_with('/') {
        return false;
    }
    if url.chars().count() > MAX_LINK_URL_CHARS {
        return false;
    }
    !url.chars().any(|c| c == '\\' || c.is_whitespace() || c.is_control())
}

/// An address a page-header action may declare: a safe relative URL, or an absolute `https://` one without user info.
pub(crate) fn is_safe_header_url(url: &str) -> bool {
    let Some(rest) = url.strip_prefix("https://") else {
        return is_safe_relative_url(url);
    };
    let host = rest.split(['/', '?', '#']).next().unwrap_or_default();
    // The same rule for the rest: no backslash, white space or control character, at most 2048 characters.
    !host.is_empty() && !host.contains('@') && is_safe_relative_url(&format!("/{}", &rest[..]))
}

/// Resolves an optional link URL for a model `M`.
pub(crate) trait UrlResolver<M>: Send + Sync {
    fn resolve(&self, record: &M) -> Option<String>;
}

struct TypedUrlResolver<M, F>(F, PhantomData<fn(&M)>);

impl<M, F> UrlResolver<M> for TypedUrlResolver<M, F>
where
    M: 'static,
    F: Fn(&M) -> Option<String> + Send + Sync + 'static,
{
    fn resolve(&self, record: &M) -> Option<String> {
        (self.0)(record)
    }
}

/// Type-erased `.url(..)` closure kept inside `ColumnSpec` and `EntrySpec`.
#[derive(Clone)]
pub(crate) struct ErasedUrlResolver {
    inner: Arc<dyn Any + Send + Sync>,
}

impl fmt::Debug for ErasedUrlResolver {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ErasedUrlResolver").finish()
    }
}

impl ErasedUrlResolver {
    pub(crate) fn new<M, F>(resolver: F) -> Self
    where
        M: 'static,
        F: Fn(&M) -> Option<String> + Send + Sync + 'static,
    {
        let erased: Arc<dyn UrlResolver<M>> = Arc::new(TypedUrlResolver(resolver, PhantomData));
        Self {
            inner: Arc::new(erased),
        }
    }

    pub(crate) fn resolve<M: 'static>(&self, record: &M) -> Option<String> {
        self.inner
            .downcast_ref::<Arc<dyn UrlResolver<M>>>()
            .and_then(|resolver| resolver.resolve(record))
    }
}

/// Evaluates `resolver` on `record` and returns the URL only if it passes [`is_safe_relative_url`].
/// Unsafe URLs are dropped and logged with `tracing::warn!` at most once per `column` in a request.
pub(crate) fn checked_link_url<'a, M: 'static>(
    resolver: &ErasedUrlResolver,
    record: &M,
    column: &'a str,
    warned: &mut HashSet<&'a str>,
) -> Option<String> {
    checked_optional_url(resolver.resolve(record), "column", column, warned)
}

/// Returns `url` only if it passes [`is_safe_relative_url`].
/// Unsafe URLs are dropped and logged with `tracing::warn!` at most once per `name` in `warned`.
pub(crate) fn checked_optional_url<'a>(
    url: Option<String>,
    kind: &'static str,
    name: &'a str,
    warned: &mut HashSet<&'a str>,
) -> Option<String> {
    let url = url?;
    if is_safe_relative_url(&url) {
        Some(url)
    } else {
        if warned.insert(name) {
            tracing::warn!(
                kind,
                name,
                "Tinoleaf dropped an unsafe link URL: URLs must start with `/` (not `//`), contain no `\\`, \
                 whitespace or control characters, and be at most 2048 characters."
            );
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::{MAX_LINK_URL_CHARS, is_safe_relative_url};

    #[test]
    fn accepts_safe_relative_urls() {
        assert!(is_safe_relative_url("/"));
        assert!(is_safe_relative_url("/admin/orders/1"));
        assert!(is_safe_relative_url("/admin/_files/products/1/image_path?index=0"));
        assert!(is_safe_relative_url(&format!(
            "/{}",
            "a".repeat(MAX_LINK_URL_CHARS - 1)
        )));
    }

    #[test]
    fn rejects_unsafe_or_oversized_urls() {
        let too_long = format!("/{}", "a".repeat(MAX_LINK_URL_CHARS));
        for bad in [
            "",
            "javascript:alert(1)",
            "//evil.example",
            "//evil.example/path",
            "/a\\b",
            "/a b",
            "/a\tb",
            "/a\nb",
            "/a\rb",
            "/a\u{0000}b",
            "/a\u{001f}b",
            "/a\u{007f}b",
            "/a\u{0085}b",
            "http://x",
            "https://example.com/a",
            "orders/1",
            too_long.as_str(),
        ] {
            assert!(!is_safe_relative_url(bad), "expected rejection for {bad:?}");
        }
    }
}
