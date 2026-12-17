package tinoleaf

import (
	"context"
	"net"
	"net/netip"
	"strconv"
	"strings"
	"sync"

	"go.laravel.com/web"
)

// RequestContext is the request a panel is handling, as Tinoleaf and the framework see it: the panel, the
// signed-in user, the client's address and port, and the request id. Read it with RequestContextFrom in a
// custom action handler (its ActionContext is a context.Context), in the Create, Update or Delete of a
// Resource, in BeforeReorder, or in any code they pass their context to, to write an audit log or to make
// the application's own authorization checks:
//
//	Delete: func(ctx context.Context, user *User, payout *Payout) error {
//		request, _ := tinoleaf.RequestContextFrom(ctx)
//		if err := audit.Record(ctx, "payout.delete", request.UserID, request.IP, request.Port, request.RequestID); err != nil {
//			return err
//		}
//		return model.Delete(ctx, payout)
//	},
//
// It is there for every signed-in request of a panel (after Access and LoginGuard let the user in), in
// every context derived from the request's.
type RequestContext struct {
	// PanelID is the id of the panel handling the request, such as "admin".
	PanelID string
	// UserID is the signed-in user's AuthIdentifier, as in GET _me.
	UserID string
	// UserRoles is the user's roles as the panel's UserRoles gives them; "" without UserRoles, or when it
	// gives none.
	UserRoles string
	// IP is the client's address as the framework reports it (r.IP()): behind a trusted proxy, the nearest
	// X-Forwarded-For hop that is not a trusted proxy; otherwise the connection's peer, whatever
	// X-Forwarded-For says (the framework drops forwarded headers from untrusted peers).
	IP string
	// Port is the client's source port: the connection's own port when IP is the peer; behind a trusted
	// proxy, the port the proxy wrote with that address in X-Forwarded-For ("203.0.113.7:54321" or
	// "[2001:db8::1]:54321"), else 0. Never the X-Forwarded-Port header, which is the port the client
	// connected to.
	Port uint16
	// RequestID is the request id that every log line of the request carries and the response returns in
	// X-Request-Id. A client may send its own (1 to 128 letters, digits, -, _, . or :), so it correlates
	// logs but is neither secret nor unique.
	RequestID string
}

// RequestContextFrom returns the panel request ctx belongs to; false outside one, such as in a command, a
// queued job, or on the sign-in routes.
func RequestContextFrom(ctx context.Context) (RequestContext, bool) {
	scope, ok := ctx.Value(requestScopeKey{}).(*requestScope)
	if !ok || scope == nil {
		return RequestContext{}, false
	}
	return scope.request, true
}

// requestScopeKey is the context key of the panel's requestScope.
type requestScopeKey struct{}

// requestScope is what the panel's access middleware keeps for the rest of the request: the context, what
// VerifyTOTP needs of the panel, and the time steps it used.
type requestScope struct {
	request RequestContext
	cipher  TOTPSecretCipher

	mu        sync.Mutex
	usedSteps []usedStep
}

// usedStep is a time step VerifyTOTP used, marked used again when the request ends: the handler's
// transaction may have rolled the first mark back.
type usedStep struct {
	userID string
	step   int64
}

func (s *requestScope) useStep(userID string, step int64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.usedSteps = append(s.usedSteps, usedStep{userID: userID, step: step})
}

// takeUsedSteps returns the steps VerifyTOTP used and forgets them.
func (s *requestScope) takeUsedSteps() []usedStep {
	s.mu.Lock()
	defer s.mu.Unlock()
	used := s.usedSteps
	s.usedSteps = nil
	return used
}

// withRequestScope returns r carrying scope in its context.
func withRequestScope(r *web.Request, scope *requestScope) *web.Request {
	return r.WithContext(context.WithValue(r.Context(), requestScopeKey{}, scope))
}

// requestScopeOf returns the panel request ctx belongs to, with the panel's cipher.
func requestScopeOf(ctx context.Context) (*requestScope, bool) {
	scope, ok := ctx.Value(requestScopeKey{}).(*requestScope)
	return scope, ok && scope != nil
}

// sourcePort is the client's source port of r: see RequestContext.Port.
func sourcePort(r *web.Request) uint16 {
	return portOf(r.RemoteAddr, r.IP(), r.Header.Values("X-Forwarded-For"))
}

// portOf is the port of the client: the peer's own when the client is the peer, else the port written with
// the nearest X-Forwarded-For entry naming client (the framework took the client from that header, which
// only a trusted proxy keeps). Port 0 is no port.
func portOf(remoteAddr, client string, forwardedFor []string) uint16 {
	peer, err := netip.ParseAddrPort(remoteAddr)
	if err != nil {
		return 0
	}
	want, err := netip.ParseAddr(client)
	if err != nil {
		return 0
	}
	want = want.Unmap()
	if peer.Addr().Unmap() == want {
		return peer.Port()
	}
	var entries []string
	for _, value := range forwardedFor {
		entries = append(entries, strings.Split(value, ",")...)
	}
	for i := len(entries) - 1; i >= 0; i-- {
		address, port, ok := forwardedEntry(entries[i])
		if ok && address == want {
			return port
		}
	}
	return 0
}

// forwardedEntry is the address and port (0 for none) of one X-Forwarded-For entry, read as the framework
// reads the client from it: 203.0.113.7, 203.0.113.7:54321, 2001:db8::1, [2001:db8::1] or
// [2001:db8::1]:443 (and the host of any other host:port form).
func forwardedEntry(entry string) (netip.Addr, uint16, bool) {
	entry = strings.TrimSpace(entry)
	if address, err := netip.ParseAddr(entry); err == nil {
		return address.Unmap(), 0, true
	}
	if address, err := netip.ParseAddrPort(entry); err == nil {
		return address.Addr().Unmap(), address.Port(), true
	}
	text, port := entry, uint16(0)
	if host, written, err := net.SplitHostPort(entry); err == nil {
		text = host
		if n, err := strconv.ParseUint(written, 10, 16); err == nil {
			port = uint16(n)
		}
	}
	address, err := netip.ParseAddr(strings.TrimSuffix(strings.TrimPrefix(text, "["), "]"))
	if err != nil {
		return netip.Addr{}, 0, false
	}
	return address.Unmap(), port, true
}
