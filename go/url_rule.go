package tinoleaf

import (
	"reflect"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/tinovn/tinoleaf/go/schema"
)

// maxLinkURLLen is the longest relative URL allowed in Row._urls and InfolistRecord._urls.
const maxLinkURLLen = 2048

// isSafeRelativeURL is the single URL rule for TextColumn and TextEntry links across the package:
// must start with "/", second byte must not be "/", valid UTF-8, at most 2048 runes, no "\",
// and no whitespace or control character.
func isSafeRelativeURL(u string) bool {
	if len(u) == 0 || u[0] != '/' {
		return false
	}
	if len(u) >= 2 && u[1] == '/' {
		return false
	}
	if !utf8.ValidString(u) || utf8.RuneCountInString(u) > maxLinkURLLen {
		return false
	}
	if strings.ContainsRune(u, '\\') {
		return false
	}
	for _, r := range u {
		if r < 0x20 || r == 0x7f || unicode.IsSpace(r) || unicode.IsControl(r) {
			return false
		}
	}
	return true
}

// linkScope says which addresses the links of a column or an entry may open.
type linkScope uint8

const (
	linkSameSite linkScope = iota
	linkExternal
	linkExternalWithHTTP
)

// allows applies the scope's rule to a non-empty address.
func (s linkScope) allows(u string) bool {
	if s == linkSameSite {
		return isSafeRelativeURL(u)
	}
	return isSafeExternalURL(u, s == linkExternalWithHTTP)
}

// rule says in the log what the scope accepts.
func (s linkScope) rule() string {
	switch s {
	case linkExternal:
		return "ExternalURL() opens only complete https:// addresses without a user name or password, backslash, whitespace or control characters, of at most 2048 characters; ExternalURLWithHTTP() also opens http:// ones"
	case linkExternalWithHTTP:
		return "ExternalURLWithHTTP() opens only complete https:// or http:// addresses without a user name or password, backslash, whitespace or control characters, of at most 2048 characters"
	default:
		return "URLs must start with / (not //), contain no backslash, whitespace or control characters, and be at most 2048 characters; ExternalURL() opens another site"
	}
}

// textLink returns the schema link mode of a text column or entry.
func textLink(url *recordURLFunc, download bool, scope linkScope) schema.TextLink {
	switch {
	case url == nil:
		return ""
	case scope != linkSameSite:
		return schema.TextLinkExternal
	case download:
		return schema.TextLinkDownload
	default:
		return schema.TextLinkPage
	}
}

// isSafeExternalURL reports whether u is an address of another site: "https://", or also "http://" when http, then a
// host name (with an optional port), without user info, "\", whitespace or control characters, at most 2048 runes.
func isSafeExternalURL(u string, http bool) bool {
	rest, ok := strings.CutPrefix(u, "https://")
	if !ok && http {
		rest, ok = strings.CutPrefix(u, "http://")
	}
	if !ok || !utf8.ValidString(u) || utf8.RuneCountInString(u) > maxLinkURLLen {
		return false
	}
	authority := rest
	if end := strings.IndexAny(rest, "/?#"); end >= 0 {
		authority = rest[:end]
	}
	host, port, hasPort := strings.Cut(authority, ":")
	if hasPort {
		if _, err := strconv.ParseUint(port, 10, 16); err != nil {
			return false
		}
	}
	for label := range strings.SplitSeq(host, ".") {
		if label == "" || strings.ContainsFunc(label, func(r rune) bool {
			return !unicode.IsLetter(r) && !unicode.IsNumber(r) && r != '-' && r != '_'
		}) {
			return false
		}
	}
	return !strings.ContainsFunc(rest, func(r rune) bool {
		return r == '\\' || unicode.IsSpace(r) || unicode.IsControl(r)
	})
}

// recordURLFunc is the type-erased per-record URL builder attached to a TextColumn or TextEntry.
type recordURLFunc struct {
	modelType reflect.Type
	fn        func(any) string
}

func makeRecordURL[M any](fn func(*M) string) *recordURLFunc {
	if fn == nil {
		panic("tinoleaf: URL requires a non-nil callback function")
	}
	return &recordURLFunc{
		modelType: reflect.TypeFor[M](),
		fn: func(record any) string {
			m, _ := record.(*M)
			if m == nil {
				return ""
			}
			return fn(m)
		},
	}
}

func (u *recordURLFunc) eval(record any) string {
	if u == nil {
		return ""
	}
	return u.fn(record)
}
