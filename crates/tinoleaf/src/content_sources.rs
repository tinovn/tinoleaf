//! [`ContentSources`]: what an app adds to the panel's Content Security Policy.

use std::collections::BTreeMap;

/// The panel's policy without additions: no inline script, styles only from the bundle (plus `style` attributes for
/// runtime values), nothing from other origins, no framing.
const POLICY: [(&str, &str); 11] = [
    ("default-src", "'self'"),
    ("script-src", "'self'"),
    ("style-src", "'self'"),
    ("style-src-attr", "'unsafe-inline'"),
    ("img-src", "'self' data:"),
    ("font-src", "'self'"),
    ("connect-src", "'self'"),
    ("frame-ancestors", "'none'"),
    ("base-uri", "'self'"),
    ("form-action", "'self'"),
    ("object-src", "'none'"),
];

/// Sources the browser may load on top of the panel's own origin, for
/// [`Panel::content_sources`](crate::Panel::content_sources):
///
/// ```ignore
/// ContentSources::new()
///     .connect("wss://chat.example.com")
///     .media("blob:")
///     .img("https:")
///     .worker("blob:")
///     .frame("blob: https://pay.example.com")
/// ```
///
/// Each method takes one or more sources separated by spaces, and can be called again to add more: `'self'`, a
/// scheme (`blob:`), or a host with an optional scheme, port and path (`https://*.example.com:8443/media/`). The
/// panel's own origin always stays allowed. Scripts, styles and framing the panel cannot be loosened.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ContentSources {
    added: BTreeMap<&'static str, Vec<String>>,
}

impl ContentSources {
    #[must_use]
    pub fn new() -> Self {
        Self::default()
    }

    /// `connect-src`: `fetch`, `WebSocket`, `EventSource`.
    #[must_use]
    pub fn connect(self, sources: &str) -> Self {
        self.add("connect-src", sources)
    }

    /// `media-src`: `<audio>` and `<video>`.
    #[must_use]
    pub fn media(self, sources: &str) -> Self {
        self.add("media-src", sources)
    }

    /// `img-src`: images; `data:` is always allowed.
    #[must_use]
    pub fn img(self, sources: &str) -> Self {
        self.add("img-src", sources)
    }

    /// `worker-src`: web workers and service workers.
    #[must_use]
    pub fn worker(self, sources: &str) -> Self {
        self.add("worker-src", sources)
    }

    /// `frame-src`: what the panel shows in an `<iframe>`, such as a PDF or a payment page.
    #[must_use]
    pub fn frame(self, sources: &str) -> Self {
        self.add("frame-src", sources)
    }

    fn add(mut self, directive: &'static str, sources: &str) -> Self {
        let added = self.added.entry(directive).or_default();
        added.extend(
            sources
                .split(' ')
                .filter(|source| !source.is_empty())
                .map(str::to_owned),
        );
        self
    }

    /// For `Panel::check`: every source must be one a browser understands, and none may start another directive.
    pub(crate) fn check(&self) -> Result<(), String> {
        for (directive, sources) in &self.added {
            if sources.is_empty() {
                return Err(format!("content_sources: `{directive}` was given no source."));
            }
            if let Some(source) = sources.iter().find(|source| !valid_source(source)) {
                return Err(format!(
                    "content_sources: `{}` is not a source for `{directive}`. Use `'self'` (with the quotes), a \
                     scheme such as `blob:`, or a host such as `https://api.example.com`, separated by spaces.",
                    source.escape_debug()
                ));
            }
        }
        Ok(())
    }

    /// The whole header value.
    pub(crate) fn policy(&self) -> String {
        let mut policy = POLICY
            .map(|(directive, sources)| (directive, sources.to_owned()))
            .to_vec();
        for (directive, sources) in &self.added {
            let index = policy
                .iter()
                .position(|(name, _)| name == directive)
                .unwrap_or_else(|| {
                    // Without a directive of its own a browser falls back to `default-src`.
                    policy.push((directive, "'self'".to_owned()));
                    policy.len() - 1
                });
            let value = &mut policy[index].1;
            for source in sources {
                if !value.split(' ').any(|known| known == source) {
                    value.push(' ');
                    value.push_str(source);
                }
            }
        }
        let directives: Vec<_> = policy
            .iter()
            .map(|(directive, sources)| format!("{directive} {sources}"))
            .collect();
        directives.join("; ")
    }
}

/// `'self'`, a scheme source or a host source of CSP level 3. The other keywords, nonces and hashes mean nothing
/// for these directives.
fn valid_source(source: &str) -> bool {
    if source == "'self'" {
        return true;
    }
    if let Some(scheme) = source.strip_suffix(':') {
        return valid_scheme(scheme);
    }
    let host = match source.split_once("://") {
        Some((scheme, host)) if valid_scheme(scheme) => host,
        Some(_) => return false,
        None => source,
    };
    let (host, path) = host.split_once('/').unwrap_or((host, ""));
    let (host, port) = host.split_once(':').unwrap_or((host, "*"));
    // Without its quotes the keyword would be a host of that name.
    !matches!(source, "self" | "none")
        && valid_host(host)
        && (port == "*"
            || port
                .parse::<u16>()
                .is_ok_and(|_| port.bytes().all(|b| b.is_ascii_digit())))
        && path
            .bytes()
            .all(|b| b.is_ascii_graphic() && !b"\"'*,;<>?#\\".contains(&b))
}

fn valid_scheme(scheme: &str) -> bool {
    scheme.starts_with(|c: char| c.is_ascii_alphabetic())
        && scheme
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'-' | b'.'))
}

/// `*`, or labels joined by dots, the first of which may be `*`.
fn valid_host(host: &str) -> bool {
    host == "*"
        || host
            .strip_prefix("*.")
            .unwrap_or(host)
            .split('.')
            .all(|label| !label.is_empty() && label.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'))
}

#[cfg(test)]
mod tests {
    use super::ContentSources;

    #[test]
    fn without_additions_the_policy_is_the_strict_one() {
        assert_eq!(
            ContentSources::new().policy(),
            "default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; \
             img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; \
             form-action 'self'; object-src 'none'"
        );
    }

    #[test]
    fn additions_go_only_to_their_directive_and_keep_the_panel_s_origin() {
        let policy = ContentSources::new()
            .connect("wss://chat.example.com")
            .connect("https://api.example.com wss://chat.example.com")
            .media("'self' blob:")
            .img("https:")
            .worker("'self' blob:")
            .frame("blob: https://api.tino.vn")
            .policy();
        assert_eq!(
            policy,
            "default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; \
             img-src 'self' data: https:; font-src 'self'; \
             connect-src 'self' wss://chat.example.com https://api.example.com; frame-ancestors 'none'; \
             base-uri 'self'; form-action 'self'; object-src 'none'; frame-src 'self' blob: https://api.tino.vn; \
             media-src 'self' blob:; worker-src 'self' blob:"
        );
    }

    #[test]
    fn only_sources_a_browser_understands_pass_the_check() {
        for good in [
            "'self'",
            "blob:",
            "https:",
            "*",
            "localhost:5173",
            "api.example.com",
            "https://*.example.com",
            "wss://chat.example.com:*",
            "https://cdn.example.com:8443/media/a-b_c.mp4",
        ] {
            ContentSources::new().img(good).check().expect(good);
        }
        for bad in [
            "",
            "  ",
            "self",
            "none",
            "'none'",
            "'unsafe-inline'",
            "'unsafe-eval'",
            "'nonce-abc'",
            "https:; script-src *",
            "https://a.example.com;script-src",
            "https://a.example.com,https://b.example.com",
            "https://",
            "https://a..example.com",
            "https://exa mple_.com",
            "https://a.*.com",
            "https://a.example.com:port",
            "https://a.example.com:99999",
            "https://a.example.com/x?y=1",
            "1http:",
            ":",
            "https://a.example.com\r\nx-evil: 1",
            "https://bánh.vn",
        ] {
            let error = ContentSources::new().connect(bad).check().expect_err(bad);
            assert!(error.contains("`connect-src`"), "{error}");
        }
    }
}
