package tinoleaf

import (
	"encoding/binary"
	"fmt"
	"slices"
	"strings"
)

// rasterImages are the types an image field takes: shown inline, and none of them runs script.
var rasterImages = []string{"image/jpeg", "image/png", "image/webp", "image/gif"}

const (
	// defaultMaxKB is a file field's limit when it sets none.
	defaultMaxKB = 5_120
	// maxKB is the largest limit a file field may set.
	maxKB = 20_480
	// maxImageSide is the largest width or height of an uploaded image, in pixels.
	maxImageSide = 8_192
)

// knownTypes are the types a file field may accept: each is read from a file's first bytes, and its
// extension names the stored file.
var knownTypes = []struct{ mime, ext string }{
	{"image/jpeg", "jpg"},
	{"image/png", "png"},
	{"image/webp", "webp"},
	{"image/gif", "gif"},
	{"application/pdf", "pdf"},
	{"application/zip", "zip"},
	{"application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"},
	{"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "xlsx"},
	{"application/vnd.openxmlformats-officedocument.presentationml.presentation", "pptx"},
}

// refusedTypes can run script in a browser or on a server; no field accepts them.
var refusedTypes = []string{
	"image/svg+xml", "text/html", "application/xhtml+xml", "text/javascript", "application/javascript",
	"text/xml", "application/xml", "application/x-httpd-php", "application/x-sh", "application/x-msdownload",
}

// fileExtension is the extension Tinoleaf stores a file of type mime under, "" for a type it does not keep.
func fileExtension(mime string) string {
	for _, known := range knownTypes {
		if known.mime == mime {
			return known.ext
		}
	}
	return ""
}

// mimeOf is the type of a stored file, from its extension; "" when Tinoleaf does not keep that extension.
func mimeOf(path string) string {
	dot := strings.LastIndexByte(path, '.')
	if dot < 0 {
		return ""
	}
	for _, known := range knownTypes {
		if known.ext == path[dot+1:] {
			return known.mime
		}
	}
	return ""
}

// refusedType says why a file field may not accept mime, "" when it may.
func refusedType(mime string) string {
	if slices.Contains(refusedTypes, mime) {
		return fmt.Sprintf("`%s` can run script in the browser and is never accepted", mime)
	}
	if fileExtension(mime) == "" {
		known := make([]string, len(knownTypes))
		for i, k := range knownTypes {
			known[i] = k.mime
		}
		return fmt.Sprintf("`%s` cannot be recognised from a file's first bytes; use one of %s", mime, strings.Join(known, ", "))
	}
	return ""
}

// validDirectory reports whether a field's folder stays inside its disk: segments of lowercase letters,
// digits, `-` and `_`, joined by single `/`.
func validDirectory(directory string) bool {
	if directory == "" {
		return false
	}
	for part := range strings.SplitSeq(directory, "/") {
		if part == "" || part == "." || part == ".." {
			return false
		}
		for _, c := range part {
			if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-' || c == '_') {
				return false
			}
		}
	}
	return true
}

// imageSize reads the width and height of a raster image from its header; ok is false when the header is
// not readable.
func imageSize(mime string, b []byte) (width, height uint32, ok bool) {
	has := func(at, n int) bool { return len(b) >= at+n }
	be16 := func(at int) uint32 { return uint32(binary.BigEndian.Uint16(b[at:])) }
	le16 := func(at int) uint32 { return uint32(binary.LittleEndian.Uint16(b[at:])) }
	le24 := func(at int) uint32 { return uint32(b[at]) | uint32(b[at+1])<<8 | uint32(b[at+2])<<16 }
	switch mime {
	case "image/png":
		if !has(12, 12) || string(b[12:16]) != "IHDR" {
			return 0, 0, false
		}
		width, height = binary.BigEndian.Uint32(b[16:]), binary.BigEndian.Uint32(b[20:])
	case "image/gif":
		if !has(6, 4) {
			return 0, 0, false
		}
		width, height = le16(6), le16(8)
	case "image/webp":
		if !has(0, 16) || string(b[0:4]) != "RIFF" || string(b[8:12]) != "WEBP" {
			return 0, 0, false
		}
		switch string(b[12:16]) {
		case "VP8 ":
			if !has(23, 7) || b[23] != 0x9d || b[24] != 0x01 || b[25] != 0x2a {
				return 0, 0, false
			}
			width, height = le16(26)&0x3fff, le16(28)&0x3fff
		case "VP8L":
			if !has(20, 5) || b[20] != 0x2f {
				return 0, 0, false
			}
			bits := binary.LittleEndian.Uint32(b[21:])
			width, height = bits&0x3fff+1, (bits>>14)&0x3fff+1
		case "VP8X":
			if !has(24, 6) {
				return 0, 0, false
			}
			width, height = le24(24)+1, le24(27)+1
		default:
			return 0, 0, false
		}
	case "image/jpeg":
		width, height, ok = jpegSize(b, has, be16)
		if !ok {
			return 0, 0, false
		}
	default:
		return 0, 0, false
	}
	return width, height, width > 0 && height > 0
}

// jpegSize walks the JPEG markers to the first start-of-frame, which holds the size.
func jpegSize(b []byte, has func(at, n int) bool, be16 func(at int) uint32) (uint32, uint32, bool) {
	if !has(0, 2) || b[0] != 0xff || b[1] != 0xd8 {
		return 0, 0, false
	}
	at := 2
	for {
		for has(at, 2) && b[at] == 0xff && b[at+1] == 0xff {
			at++
		}
		if !has(at, 4) || b[at] != 0xff {
			return 0, 0, false
		}
		marker, length := b[at+1], int(be16(at+2))
		if marker >= 0xc0 && marker <= 0xcf && marker != 0xc4 && marker != 0xc8 && marker != 0xcc {
			if !has(at+5, 4) {
				return 0, 0, false
			}
			return be16(at + 7), be16(at + 5), true
		}
		if length < 2 {
			return 0, 0, false
		}
		at += 2 + length
	}
}

// shownInline reports whether a file of type mime is shown in the browser rather than downloaded.
func shownInline(mime string) bool {
	return slices.Contains(rasterImages, mime)
}
