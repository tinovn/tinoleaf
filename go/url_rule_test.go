package tinoleaf

import (
	"strings"
	"testing"

	"github.com/tinovn/tinoleaf/go/schema"
)

func TestExternalURLRule(t *testing.T) {
	longest := "https://example.com/" + strings.Repeat("a", maxLinkURLLen-20)
	for _, good := range []string{
		"https://example.com",
		"https://example.com:8443/a?b=1&c=@d#e",
		"https://tiệm-bánh.vn/bài-viết",
		longest,
	} {
		if !isSafeExternalURL(good, false) {
			t.Errorf("expected %q to pass", good)
		}
	}
	for _, bad := range []string{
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
		longest + "a",
	} {
		if isSafeExternalURL(bad, true) {
			t.Errorf("expected %q to be refused", bad)
		}
	}
	if isSafeExternalURL("http://example.com/a", false) || !isSafeExternalURL("http://example.com/a", true) {
		t.Error("http:// passes only when it is asked for")
	}
}

func TestExternalURLLinkMode(t *testing.T) {
	type post struct{ Link string }
	p := &post{}
	address := func(p *post) string { return p.Link }
	column := NewTextColumn(&p.Link).URL(address).Download().ExternalURL()
	if got := column.def.build(nodeName{Name: "link"}).(schema.TextColumn).Link; got != schema.TextLinkExternal {
		t.Errorf("column link = %q", got)
	}
	entry := NewTextEntry(&p.Link).URL(address).ExternalURLWithHTTP()
	if got := entry.def.build(nodeName{Name: "link"}).(schema.TextEntry).Link; got != schema.TextLinkExternal {
		t.Errorf("entry link = %q", got)
	}
	if column.def.external.allows("http://example.com") || !entry.def.external.allows("http://example.com") {
		t.Error("only ExternalURLWithHTTP opens http://")
	}
	cols := []compiledColumn{{name: "link", external: linkExternal}}
	if err := checkColumnURLs("posts", cols, nil); err == nil || !strings.Contains(err.Error(), "ExternalURL() without URL(..)") {
		t.Errorf("a column without URL(..) must stop startup, got %v", err)
	}
}
