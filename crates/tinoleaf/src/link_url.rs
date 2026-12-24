//! Safe link URL rules and type-erased URL resolver shared by `TextColumn` and `TextEntry`.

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
    is_safe_relative_url(url) || is_safe_external_url(url, false)
}

/// An address of another site: `https://`, or also `http://` when `http`, then a host name (with an optional port),
/// without user info, `\`, whitespace or control characters, and at most 2048 characters long.
pub(crate) fn is_safe_external_url(url: &str, http: bool) -> bool {
    let rest = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://").filter(|_| http));
    let Some(rest) = rest else {
        return false;
    };
    let authority = rest.split(['/', '?', '#']).next().unwrap_or_default();
    let (host, port) = authority.split_once(':').unwrap_or((authority, "443"));
    host.split('.')
        .all(|label| !label.is_empty() && label.chars().all(|c| c.is_alphanumeric() || matches!(c, '-' | '_')))
        && port.bytes().all(|b| b.is_ascii_digit())
        && port.parse::<u16>().is_ok()
        && url.chars().count() <= MAX_LINK_URL_CHARS
        && !rest.chars().any(|c| c == '\\' || c.is_whitespace() || c.is_control())
}

/// Which addresses the links of a column or an entry may open.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum LinkScope {
    /// A page or a file of this site.
    #[default]
    SameSite,
    /// Another site, over `https://`, or also over plain `http://`.
    External { http: bool },
}

impl LinkScope {
    fn allows(self, url: &str) -> bool {
        match self {
            Self::SameSite => is_safe_relative_url(url),
            Self::External { http } => is_safe_external_url(url, http),
        }
    }

    fn rule(self) -> &'static str {
        match self {
            Self::SameSite => {
                "URLs must start with `/` (not `//`), contain no `\\`, whitespace or control characters, and be at \
                 most 2048 characters. A column, an entry or a record's action opens another site with \
                 `.external_url()`."
            }
            Self::External { http: false } => {
                "`.external_url()` opens only complete `https://` addresses, without a user name or password, `\\`, \
                 whitespace or control characters, of at most 2048 characters. Columns and entries take \
                 `http://` ones with `.external_url_with_http()`."
            }
            Self::External { http: true } => {
                "`.external_url_with_http()` opens only complete `https://` or `http://` addresses, without a user \
                 name or password, `\\`, whitespace or control characters, of at most 2048 characters."
            }
        }
    }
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
    pub(crate) scope: LinkScope,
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
            scope: LinkScope::SameSite,
        }
    }

    pub(crate) fn with_scope(self, scope: LinkScope) -> Self {
        Self { scope, ..self }
    }

    pub(crate) fn resolve<M: 'static>(&self, record: &M) -> Option<String> {
        self.inner
            .downcast_ref::<Arc<dyn UrlResolver<M>>>()
            .and_then(|resolver| resolver.resolve(record))
    }
}

/// Evaluates `resolver` on `record` and returns the URL only if its [`LinkScope`] allows it.
/// Other URLs are dropped and logged with `tracing::warn!` at most once per `column` in a request.
pub(crate) fn checked_link_url<'a, M: 'static>(
    resolver: &ErasedUrlResolver,
    record: &M,
    column: &'a str,
    warned: &mut HashSet<&'a str>,
) -> Option<String> {
    checked_scoped_url(resolver.resolve(record), resolver.scope, "column", column, warned)
}

/// Returns `url` only if it passes [`is_safe_relative_url`].
/// Unsafe URLs are dropped and logged with `tracing::warn!` at most once per `name` in `warned`.
pub(crate) fn checked_optional_url<'a>(
    url: Option<String>,
    kind: &'static str,
    name: &'a str,
    warned: &mut HashSet<&'a str>,
) -> Option<String> {
    checked_scoped_url(url, LinkScope::SameSite, kind, name, warned)
}

/// Returns `url` only if `scope` allows it. Other URLs are dropped and logged with `tracing::warn!` at most once per
/// `name` in `warned`. The address itself stays out of the log: it may hold a password.
pub(crate) fn checked_scoped_url<'a>(
    url: Option<String>,
    scope: LinkScope,
    kind: &'static str,
    name: &'a str,
    warned: &mut HashSet<&'a str>,
) -> Option<String> {
    let url = url?;
    if scope.allows(&url) {
        Some(url)
    } else {
        if warned.insert(name) {
            tracing::warn!(kind, name, "Tinoleaf dropped an unsafe link URL: {}", scope.rule());
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::{MAX_LINK_URL_CHARS, is_safe_external_url, is_safe_relative_url};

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

    #[test]
    fn external_urls_are_complete_https_addresses_without_user_info() {
        let longest = format!("https://example.com/{}", "a".repeat(MAX_LINK_URL_CHARS - 20));
        for good in [
            "https://example.com",
            "https://example.com:8443/a?b=1&c=@d#e",
            "https://tiệm-bánh.vn/bài-viết",
            longest.as_str(),
        ] {
            assert!(is_safe_external_url(good, false), "expected {good:?} to pass");
        }
        let too_long = format!("{longest}a");
        for bad in [
            "",
            "/admin",
            "//example.com",
            "example.com",
            "https://",
            "https:///a",
            "https://?a",
            "https://a..b/c",
            "https://.vn",
            "https://user@example.com",
            "https://user:pass@example.com",
            "https://example.com:port/",
            "https://example.com:99999/",
            "https://example.com:/",
            "https://exa%6dple.com",
            "https://example.com/a b",
            "https://example.com\\@evil.example",
            "https://example.com/a\nb",
            "javascript:alert(1)",
            "data:text/html,x",
            "ftp://example.com",
            too_long.as_str(),
        ] {
            assert!(!is_safe_external_url(bad, true), "expected rejection for {bad:?}");
        }
        assert!(!is_safe_external_url("http://example.com/a", false));
        assert!(is_safe_external_url("http://example.com/a", true));
    }
}
