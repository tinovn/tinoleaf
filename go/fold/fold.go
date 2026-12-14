// Package fold folds Vietnamese search text for accent-insensitive matching and
// formats SQL LIKE patterns.
package fold

import (
	"strings"
	"unicode"
)

// Letter pairs a lower-case plain ASCII letter with the Vietnamese marked
// letters (lower and upper case) that fold to it.
type Letter struct {
	// Plain is the lower-case ASCII letter that every rune in Marked folds to.
	Plain rune
	// Marked holds the lower- and upper-case Vietnamese letters that fold to Plain.
	Marked string
}

// Table lists the Vietnamese letters with diacritics (132 marked vowels plus đ
// and Đ, in lower and upper case) grouped by the plain letter they fold to.
// SQLite column folding uses the same table so both sides agree.
var Table = []Letter{
	{Plain: 'a', Marked: "àáạảãâầấậẩẫăằắặẳẵÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴ"},
	{Plain: 'e', Marked: "èéẹẻẽêềếệểễÈÉẸẺẼÊỀẾỆỂỄ"},
	{Plain: 'i', Marked: "ìíịỉĩÌÍỊỈĨ"},
	{Plain: 'o', Marked: "òóọỏõôồốộổỗơờớợởỡÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠ"},
	{Plain: 'u', Marked: "ùúụủũưừứựửữÙÚỤỦŨƯỪỨỰỬỮ"},
	{Plain: 'y', Marked: "ỳýỵỷỹỲÝỴỶỸ"},
	{Plain: 'd', Marked: "đĐ"},
}

var markedToPlain = func() map[rune]rune {
	m := make(map[rune]rune, 134)
	for _, row := range Table {
		for _, r := range row.Marked {
			m[r] = row.Plain
		}
	}
	return m
}()

// Fold folds s for search: combining marks in U+0300–U+036F (decomposed text)
// are dropped, each Vietnamese letter in Table is mapped to its plain letter,
// and every rune is lower-cased with unicode.ToLower.
// For example, Fold("Bánh KEM Đặc") returns "banh kem dac".
func Fold(s string) string {
	var b strings.Builder
	b.Grow(len(s))
	for _, r := range s {
		if r >= '\u0300' && r <= '\u036f' {
			continue
		}
		if plain, ok := markedToPlain[r]; ok {
			r = plain
		}
		b.WriteRune(unicode.ToLower(r))
	}
	return b.String()
}

// Contains returns the SQL LIKE pattern for "contains" matching (`LIKE ? ESCAPE '\'`):
// s wrapped in `%`, with `\`, `%`, and `_` each escaped by `\`.
// Contains does not fold s; the caller folds the search text with Fold first.
func Contains(s string) string {
	var b strings.Builder
	b.Grow(len(s) + 2)
	b.WriteByte('%')
	for _, r := range s {
		if r == '\\' || r == '%' || r == '_' {
			b.WriteByte('\\')
		}
		b.WriteRune(r)
	}
	b.WriteByte('%')
	return b.String()
}
