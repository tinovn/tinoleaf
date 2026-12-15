package tinoleaf

import (
	"bytes"
	"slices"
	"testing"
)

func TestParseCSVKeepsQuotedCellsAndBlankLines(t *testing.T) {
	records, ok := parseCSV("a,\"b, \"\"c\"\"\"\r\n\r\n\"d\ne\",\nf")
	if !ok {
		t.Fatal("parseCSV refused a valid file")
	}
	want := [][]string{{"a", `b, "c"`}, {""}, {"d\ne", ""}, {"f"}}
	if !slices.EqualFunc(records, want, slices.Equal) {
		t.Fatalf("records = %q, want %q", records, want)
	}
	if _, ok := parseCSV("a,\"b\nc"); ok {
		t.Fatal("parseCSV accepted an unclosed quote")
	}
}

func TestCSVDefuseLeavesPlainNumbersAlone(t *testing.T) {
	for cell, want := range map[string]string{
		"=SUM(A1)":     "'=SUM(A1)",
		"  @cmd":       "'  @cmd",
		"+84903123214": "'+84903123214",
		"\tx":          "'\tx",
		"-12.5":        "-12.5",
		"-":            "'-",
		"Bánh":         "Bánh",
	} {
		if got := csvDefuse(cell); got != want {
			t.Errorf("csvDefuse(%q) = %q, want %q", cell, got, want)
		}
	}
	var out bytes.Buffer
	writeCSVRecord(&out, []string{"a", "b,c", `d"e`})
	if got := out.String(); got != "a,\"b,c\",\"d\"\"e\"\r\n" {
		t.Fatalf("writeCSVRecord = %q", got)
	}
}
