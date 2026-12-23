//! Who sent the request a panel is handling, and from where, for the app's own audit log and checks.

use std::future::Future;
use std::net::{IpAddr, SocketAddr};
use std::sync::{Arc, Mutex};

use laravel::axum::extract::ConnectInfo;
use laravel::http::Request;

use crate::two_factor::TotpSecretCipher;

/// The request a panel is handling, as Tinoleaf and the framework see it: the panel, the signed-in user, the
/// client's address and port, and the request id. Read it with [`RequestContext::current`] in a custom
/// action handler, a [`Resource`](crate::Resource) `create`, `update` or `delete`, `before_reorder`, or any
/// code they call, to write an audit log or to make the app's own authorization checks:
///
/// ```ignore
/// async fn delete(record: Payout) -> laravel::Result<()> {
///     let request = tinoleaf::RequestContext::current().expect("a panel request");
///     audit::record("payout.delete", &request.user_id, request.ip, request.port, request.request_id.as_deref())
///         .await?;
///     record.delete().await
/// }
/// ```
///
/// It is there for every signed-in request of a panel (after `access(..)` and `login_guard(..)` let the
/// user in), in the task that handles it. A task spawned with `tokio::spawn` or `laravel::task::spawn`
/// does not see it: read it first and move the copy in.
#[derive(Clone, Debug, PartialEq, Eq)]
#[non_exhaustive]
pub struct RequestContext {
    /// The id of the panel handling the request, such as `admin`.
    pub panel_id: String,
    /// The signed-in user's auth id as text, such as `12`, as in `GET _me`.
    pub user_id: String,
    /// The user's roles as the panel's [`user_roles`](crate::Panel::user_roles) gives them; `None` without
    /// `user_roles(..)`, or when it gives none.
    pub user_roles: Option<String>,
    /// The client's address as the framework reports it (`request.ip()`): behind a trusted proxy, the
    /// nearest `X-Forwarded-For` hop that is not a trusted proxy; otherwise the connection's peer, whatever
    /// `X-Forwarded-For` says (the framework drops forwarded headers from untrusted peers).
    pub ip: IpAddr,
    /// The client's source port: the connection's own port when [`ip`](Self::ip) is the peer; behind a
    /// trusted proxy, the port the proxy wrote with that address in `X-Forwarded-For`
    /// (`203.0.113.7:54321` or `[2001:db8::1]:54321`), else `None`. Never the `X-Forwarded-Port` header,
    /// which is the port the client connected to.
    pub port: Option<u16>,
    /// The request id that every log line of the request carries and the response returns in
    /// `X-Request-Id`. A client may send its own (1 to 128 letters, digits, `-`, `_`, `.` or `:`), so it
    /// correlates logs but is neither secret nor unique.
    pub request_id: Option<String>,
}

impl RequestContext {
    /// The request the current task is handling for a panel; `None` outside one, such as in a command, a
    /// queued job, a spawned task, or on the sign-in routes.
    #[must_use]
    pub fn current() -> Option<Self> {
        CURRENT.try_with(|scope| scope.request.clone()).ok()
    }
}

/// What the panel's access middleware keeps for the rest of the request: the context, what
/// [`verify_totp`](crate::two_factor::verify_totp) needs of the panel, and the time steps it used.
#[derive(Clone)]
pub(crate) struct Scope {
    pub(crate) request: RequestContext,
    pub(crate) cipher: Option<Arc<dyn TotpSecretCipher>>,
    pub(crate) login_ip_limit: u32,
    pub(crate) used_steps: Arc<Mutex<Vec<UsedStep>>>,
}

/// A time step `verify_totp` used, marked used again when the request ends: the handler's transaction may
/// have rolled the first mark back.
pub(crate) struct UsedStep {
    pub(crate) user_id: String,
    pub(crate) step: i64,
}

tokio::task_local! {
    static CURRENT: Scope;
}

/// Runs `future` with `scope` as the current request.
pub(crate) fn scope<F: Future>(scope: Scope, future: F) -> impl Future<Output = F::Output> {
    CURRENT.scope(scope, future)
}

/// The current panel request, with the panel's cipher.
pub(crate) fn current_scope() -> Option<Scope> {
    CURRENT.try_with(Clone::clone).ok()
}

/// The client's source port of `request`: see [`RequestContext::port`].
pub(crate) fn source_port(request: &Request) -> Option<u16> {
    let peer = request.extension::<ConnectInfo<SocketAddr>>().map(|info| info.0);
    let forwarded_for = request
        .headers()
        .get_all("x-forwarded-for")
        .iter()
        .filter_map(|value| value.to_str().ok());
    port_of(peer, request.ip(), forwarded_for)
}

/// The port of the client `client`: the peer's own when the client is the peer, else the port written with
/// the nearest `X-Forwarded-For` entry naming `client` (the framework took the client from that header,
/// which only a trusted proxy keeps). Port 0 is no port.
fn port_of<'a>(peer: Option<SocketAddr>, client: IpAddr, forwarded_for: impl Iterator<Item = &'a str>) -> Option<u16> {
    let peer = peer?;
    let port = if peer.ip().to_canonical() == client {
        Some(peer.port())
    } else {
        let entries: Vec<&str> = forwarded_for.flat_map(|value| value.split(',')).collect();
        entries
            .into_iter()
            .rev()
            .filter_map(forwarded_entry)
            .find(|(address, _)| *address == client)
            .and_then(|(_, port)| port)
    };
    port.filter(|port| *port != 0)
}

/// The address and port of one `X-Forwarded-For` entry: `203.0.113.7`, `203.0.113.7:54321`,
/// `2001:db8::1`, `[2001:db8::1]` or `[2001:db8::1]:443`.
fn forwarded_entry(entry: &str) -> Option<(IpAddr, Option<u16>)> {
    let entry = entry.trim();
    if let Ok(address) = entry.parse::<IpAddr>() {
        return Some((address.to_canonical(), None));
    }
    if let Ok(address) = entry.parse::<SocketAddr>() {
        return Some((address.ip().to_canonical(), Some(address.port())));
    }
    let bracketed = entry.strip_prefix('[')?.strip_suffix(']')?;
    bracketed
        .parse::<IpAddr>()
        .ok()
        .map(|address| (address.to_canonical(), None))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn port(peer: &str, client: &str, forwarded_for: &[&str]) -> Option<u16> {
        port_of(
            Some(peer.parse().unwrap()),
            client.parse().unwrap(),
            forwarded_for.iter().copied(),
        )
    }

    #[test]
    fn a_direct_client_has_the_connection_port() {
        assert_eq!(port("203.0.113.7:54321", "203.0.113.7", &[]), Some(54321));
        // An IPv4 client seen by a server listening on `::`.
        assert_eq!(port("[::ffff:203.0.113.7]:54321", "203.0.113.7", &[]), Some(54321));
        // Forwarded headers do not change a direct client (the framework drops them from untrusted peers).
        assert_eq!(
            port("203.0.113.7:54321", "203.0.113.7", &["198.51.100.9:1111"]),
            Some(54321)
        );
    }

    #[test]
    fn behind_a_trusted_proxy_the_port_comes_with_the_client_entry() {
        assert_eq!(
            port("10.0.0.1:40000", "203.0.113.7", &["203.0.113.7:54321"]),
            Some(54321)
        );
        assert_eq!(
            port(
                "10.0.0.1:40000",
                "203.0.113.7",
                &["198.51.100.9:1111, 203.0.113.7:54321, 10.0.0.2:5000"]
            ),
            Some(54321)
        );
        assert_eq!(port("10.0.0.1:40000", "2001:db8::1", &["[2001:db8::1]:443"]), Some(443));
        assert_eq!(port("10.0.0.1:40000", "203.0.113.7", &["::ffff:203.0.113.7"]), None);
        // Several header lines read as one list.
        assert_eq!(
            port("10.0.0.1:40000", "203.0.113.7", &["198.51.100.9", "203.0.113.7:2000"]),
            Some(2000)
        );
    }

    #[test]
    fn behind_a_trusted_proxy_without_a_port_there_is_none() {
        // Never the proxy's own port.
        assert_eq!(port("10.0.0.1:40000", "203.0.113.7", &["203.0.113.7"]), None);
        assert_eq!(
            port("10.0.0.1:40000", "203.0.113.7", &["[2001:db8::1]", "203.0.113.7"]),
            None
        );
        assert_eq!(port("10.0.0.1:40000", "203.0.113.7", &["junk, 203.0.113.7"]), None);
        assert_eq!(port("10.0.0.1:40000", "203.0.113.7", &[]), None);
    }

    #[test]
    fn port_zero_and_an_unknown_peer_give_no_port() {
        assert_eq!(port("127.0.0.1:0", "127.0.0.1", &[]), None);
        assert_eq!(port_of(None, "127.0.0.1".parse().unwrap(), std::iter::empty()), None);
    }
}
