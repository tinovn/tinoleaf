package tinoleaf

import (
	"encoding/binary"
	"strings"
	"testing"
)

func TestOnlyTypesReadFromBytesAndNeverScriptsAreAccepted(t *testing.T) {
	for _, ok := range []string{"image/png", "application/pdf"} {
		if why := refusedType(ok); why != "" {
			t.Errorf("%s: %s", ok, why)
		}
	}
	for mime, want := range map[string]string{"image/svg+xml": "never accepted", "text/html": "never accepted", "text/csv": "cannot be recognised"} {
		if why := refusedType(mime); !strings.Contains(why, want) {
			t.Errorf("%s: %q", mime, why)
		}
	}
	if mimeOf("products/ab12.webp") != "image/webp" || mimeOf("products/ab12.svg") != "" {
		t.Error("mimeOf")
	}
	if !shownInline("image/gif") || shownInline("application/pdf") {
		t.Error("shownInline")
	}
}

func TestDirectoriesStayInsideTheDisk(t *testing.T) {
	for _, ok := range []string{"products", "shop/products-2026", "a_b/c"} {
		if !validDirectory(ok) {
			t.Errorf("%q refused", ok)
		}
	}
	for _, bad := range []string{"", "/products", "products/", "../etc", "a/../b", "a//b", "Products", "a b", `a\b`} {
		if validDirectory(bad) {
			t.Errorf("%q accepted", bad)
		}
	}
}

func TestImageSizesComeFromHeaders(t *testing.T) {
	png := []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR")
	png = binary.BigEndian.AppendUint32(png, 640)
	png = binary.BigEndian.AppendUint32(png, 480)
	jpeg := []byte{0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0xe0, 0x02, 0x80}
	vp8x := append([]byte("RIFF\x00\x00\x00\x00WEBPVP8X\x0a\x00\x00\x00\x00\x00\x00\x00"), 0x7f, 0x02, 0x00, 0xdf, 0x01, 0x00)
	for _, c := range []struct {
		mime string
		data []byte
		w, h uint32
		ok   bool
	}{
		{"image/png", png, 640, 480, true},
		{"image/gif", []byte("GIF89a\x20\x03\x58\x02"), 800, 600, true},
		{"image/jpeg", jpeg, 640, 480, true},
		{"image/webp", vp8x, 640, 480, true},
		{"image/png", []byte("\x89PNG\r\n\x1a\n"), 0, 0, false},
		{"image/jpeg", []byte{0xff, 0xd8, 0xff, 0xd9}, 0, 0, false},
	} {
		w, h, ok := imageSize(c.mime, c.data)
		if w != c.w || h != c.h || ok != c.ok {
			t.Errorf("%s: %d×%d %v", c.mime, w, h, ok)
		}
	}
}
