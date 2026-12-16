package tinoleaf

import (
	"reflect"
	"strings"
	"unicode"
	"unicode/utf8"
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
