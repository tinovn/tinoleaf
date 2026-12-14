package tinoleaf

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// defaultLabel is the label of a column or field without .Label: category_id → "Category",
// published_at → "Published at". Panels in Vietnamese set their own.
func defaultLabel(column string) string {
	spaced := strings.ReplaceAll(strings.TrimSuffix(column, "_id"), "_", " ")
	first, size := utf8.DecodeRuneInString(spaced)
	if size == 0 {
		return ""
	}
	return string(unicode.ToUpper(first)) + spaced[size:]
}

// relationKey is the row key of a column shown through a relationship: category_id + name → category.name.
func relationKey(foreignKey, title string) string {
	return strings.TrimSuffix(foreignKey, "_id") + "." + title
}
