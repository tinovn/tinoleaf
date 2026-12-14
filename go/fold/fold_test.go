package fold_test

import (
	"go/ast"
	"go/parser"
	"go/token"
	"strings"
	"testing"
	"unicode"

	"github.com/tinovn/tinoleaf/go/fold"
)

// Every Vietnamese letter with marks, written out here rather than read from
// fold.Table so a letter missing from or added to the table fails a test.
// One slice per plain letter: lower case, then upper case.
var (
	markedA = []rune{
		'à', 'á', 'ạ', 'ả', 'ã', 'â', 'ầ', 'ấ', 'ậ', 'ẩ', 'ẫ', 'ă', 'ằ', 'ắ', 'ặ', 'ẳ', 'ẵ',
		'À', 'Á', 'Ạ', 'Ả', 'Ã', 'Â', 'Ầ', 'Ấ', 'Ậ', 'Ẩ', 'Ẫ', 'Ă', 'Ằ', 'Ắ', 'Ặ', 'Ẳ', 'Ẵ',
	}
	markedE = []rune{
		'è', 'é', 'ẹ', 'ẻ', 'ẽ', 'ê', 'ề', 'ế', 'ệ', 'ể', 'ễ',
		'È', 'É', 'Ẹ', 'Ẻ', 'Ẽ', 'Ê', 'Ề', 'Ế', 'Ệ', 'Ể', 'Ễ',
	}
	markedI = []rune{
		'ì', 'í', 'ị', 'ỉ', 'ĩ',
		'Ì', 'Í', 'Ị', 'Ỉ', 'Ĩ',
	}
	markedO = []rune{
		'ò', 'ó', 'ọ', 'ỏ', 'õ', 'ô', 'ồ', 'ố', 'ộ', 'ổ', 'ỗ', 'ơ', 'ờ', 'ớ', 'ợ', 'ở', 'ỡ',
		'Ò', 'Ó', 'Ọ', 'Ỏ', 'Õ', 'Ô', 'Ồ', 'Ố', 'Ộ', 'Ổ', 'Ỗ', 'Ơ', 'Ờ', 'Ớ', 'Ợ', 'Ở', 'Ỡ',
	}
	markedU = []rune{
		'ù', 'ú', 'ụ', 'ủ', 'ũ', 'ư', 'ừ', 'ứ', 'ự', 'ử', 'ữ',
		'Ù', 'Ú', 'Ụ', 'Ủ', 'Ũ', 'Ư', 'Ừ', 'Ứ', 'Ự', 'Ử', 'Ữ',
	}
	markedY = []rune{
		'ỳ', 'ý', 'ỵ', 'ỷ', 'ỹ',
		'Ỳ', 'Ý', 'Ỵ', 'Ỷ', 'Ỹ',
	}
	markedD = []rune{'đ', 'Đ'}

	markedGroups = []struct {
		plain   rune
		letters []rune
	}{
		{'a', markedA},
		{'e', markedE},
		{'i', markedI},
		{'o', markedO},
		{'u', markedU},
		{'y', markedY},
		{'d', markedD},
	}
)

func TestTableHas134DistinctNonASCIILettersAndMatchesExpectedRows(t *testing.T) {
	if len(fold.Table) != len(markedGroups) {
		t.Fatalf("len(Table) = %d, want %d", len(fold.Table), len(markedGroups))
	}

	wantSet := make(map[rune]rune, 134)
	for _, g := range markedGroups {
		for _, r := range g.letters {
			wantSet[r] = g.plain
		}
	}

	var count int
	seen := make(map[rune]bool, 134)
	for i, row := range fold.Table {
		wantGroup := markedGroups[i]
		if row.Plain != wantGroup.plain {
			t.Errorf("Table[%d].Plain = %q, want %q", i, row.Plain, wantGroup.plain)
		}
		if row.Marked != string(wantGroup.letters) {
			t.Errorf("Table[%d].Marked = %q, want %q", i, row.Marked, string(wantGroup.letters))
		}
		for _, r := range row.Marked {
			count++
			if r <= unicode.MaxASCII {
				t.Errorf("ASCII letter %q in Table", r)
			}
			if seen[r] {
				t.Errorf("letter %q is in Table twice", r)
			}
			seen[r] = true
			if wantPlain, ok := wantSet[r]; !ok || wantPlain != row.Plain {
				t.Errorf("unexpected letter %q mapped to %q in Table", r, row.Plain)
			}
		}
	}
	if count != 134 {
		t.Fatalf("total letters in Table = %d, want 134", count)
	}
	if len(seen) != len(wantSet) {
		t.Fatalf("distinct letters in Table = %d, want %d", len(seen), len(wantSet))
	}
}

func TestEveryMarkedLetterFoldsToItsPlainLowerCaseLetter(t *testing.T) {
	var count int
	for _, g := range markedGroups {
		count += len(g.letters)
		want := string(g.plain)
		for _, letter := range g.letters {
			if got := fold.Fold(string(letter)); got != want {
				t.Errorf("Fold(%q) = %q, want %q", string(letter), got, want)
			}
		}
	}
	if count != 134 {
		t.Fatalf("markedGroups count = %d, want 134", count)
	}
}

func TestUpperCaseASCIIIsLoweredAndDigitsSpacesPunctuationAreKept(t *testing.T) {
	cases := []struct {
		in, want string
	}{
		{"Bánh KEM Đặc", "banh kem dac"},
		{"Bánh KEM Đặc biệt 20cm!", "banh kem dac biet 20cm!"},
		{"ĐỒ UỐNG", "do uong"},
		{"ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz"},
		{
			"0123456789 .,;:!?'\"-+*/=()[]{}<>@#$&|~^`",
			"0123456789 .,;:!?'\"-+*/=()[]{}<>@#$&|~^`",
		},
	}
	for _, c := range cases {
		if got := fold.Fold(c.in); got != c.want {
			t.Errorf("Fold(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

func TestDecomposedTextFoldsLikeComposedText(t *testing.T) {
	cases := []struct {
		decomposed string
		composed   string
		want       string
	}{
		{"Ba\u0301nh", "Bánh", "banh"},
		{"Đo\u0302\u0300", "Đồ", "do"},
		{"Tie\u0302\u0301ng Vie\u0323\u0302t", "Tiếng Việt", "tieng viet"},
		{"U\u031b\u0301NG Đa\u0306\u0323c", "ỨNG Đặc", "ung dac"},
	}
	for _, c := range cases {
		gotDecomposed := fold.Fold(c.decomposed)
		gotComposed := fold.Fold(c.composed)
		if gotDecomposed != gotComposed {
			t.Errorf("Fold(%q) = %q != Fold(%q) = %q", c.decomposed, gotDecomposed, c.composed, gotComposed)
		}
		if gotDecomposed != c.want {
			t.Errorf("Fold(%q) = %q, want %q", c.decomposed, gotDecomposed, c.want)
		}
	}
}

func TestEveryCombiningMarkIsDroppedAndItsNeighboursAreKept(t *testing.T) {
	var marks strings.Builder
	for r := '\u0300'; r <= '\u036f'; r++ {
		marks.WriteRune(r)
	}
	in := "a" + marks.String() + "b"
	if got := fold.Fold(in); got != "ab" {
		t.Errorf("Fold(a + U+0300..U+036F + b) = %q, want %q", got, "ab")
	}
	if got := fold.Fold("\u02ff\u0371"); got != "\u02ff\u0371" {
		t.Errorf("Fold(\"\\u02ff\\u0371\") = %q, want %q", got, "\u02ff\u0371")
	}
}

func TestEmptyTextStaysEmptyAndWhitespaceIsNotTrimmed(t *testing.T) {
	cases := []struct {
		in, want string
	}{
		{"", ""},
		{" ", " "},
		{"  Bánh \t KEM\n", "  banh \t kem\n"},
	}
	for _, c := range cases {
		if got := fold.Fold(c.in); got != c.want {
			t.Errorf("Fold(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

func TestLikeWildcardsAndBackslashAreKeptByFold(t *testing.T) {
	cases := []struct {
		in, want string
	}{
		{`100%_a\b`, `100%_a\b`},
		{`%Đ_\`, `%d_\`},
	}
	for _, c := range cases {
		if got := fold.Fold(c.in); got != c.want {
			t.Errorf("Fold(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

func TestLettersOfOtherLanguagesAndScripts(t *testing.T) {
	cases := []struct {
		in, want string
	}{
		{"Ñ", "ñ"},
		{"Straße", "straße"},
		{"日本語", "日本語"},
	}
	for _, c := range cases {
		if got := fold.Fold(c.in); got != c.want {
			t.Errorf("Fold(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

func TestContainsEscapesLikeWildcardsAndBackslash(t *testing.T) {
	cases := []struct {
		in, want string
	}{
		{`50%_off\`, `%50\%\_off\\%`},
		{"banh kem", "%banh kem%"},
		{"", "%%"},
		{`\%_`, `%\\\%\_%`},
		{"Bánh", "%Bánh%"},
		{fold.Fold(`Bánh 50%_off\`), `%banh 50\%\_off\\%`},
	}
	for _, c := range cases {
		if got := fold.Contains(c.in); got != c.want {
			t.Errorf("Contains(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

func TestEveryExportedIdentifierHasADocComment(t *testing.T) {
	fset := token.NewFileSet()
	file, err := parser.ParseFile(fset, "fold.go", nil, parser.ParseComments)
	if err != nil {
		t.Fatal(err)
	}
	if file.Doc == nil || !strings.HasPrefix(strings.TrimSpace(file.Doc.Text()), "Package fold ") {
		t.Error("package fold has no doc comment starting with 'Package fold '")
	}
	for _, decl := range file.Decls {
		switch d := decl.(type) {
		case *ast.FuncDecl:
			if d.Name.IsExported() && (d.Doc == nil || !strings.HasPrefix(strings.TrimSpace(d.Doc.Text()), d.Name.Name+" ")) {
				t.Errorf("func %s has no doc comment starting with its name", d.Name.Name)
			}
		case *ast.GenDecl:
			for _, spec := range d.Specs {
				switch s := spec.(type) {
				case *ast.TypeSpec:
					doc := s.Doc
					if doc == nil {
						doc = d.Doc
					}
					if s.Name.IsExported() && (doc == nil || !strings.HasPrefix(strings.TrimSpace(doc.Text()), s.Name.Name+" ")) {
						t.Errorf("type %s has no doc comment starting with its name", s.Name.Name)
					}
					if st, ok := s.Type.(*ast.StructType); ok && s.Name.IsExported() {
						for _, field := range st.Fields.List {
							for _, name := range field.Names {
								if name.IsExported() && (field.Doc == nil || !strings.HasPrefix(strings.TrimSpace(field.Doc.Text()), name.Name+" ")) {
									t.Errorf("field %s.%s has no doc comment starting with its name", s.Name.Name, name.Name)
								}
							}
						}
					}
				case *ast.ValueSpec:
					doc := s.Doc
					if doc == nil {
						doc = d.Doc
					}
					for _, name := range s.Names {
						if name.IsExported() && (doc == nil || !strings.HasPrefix(strings.TrimSpace(doc.Text()), name.Name+" ")) {
							t.Errorf("value %s has no doc comment starting with its name", name.Name)
						}
					}
				}
			}
		}
	}
}
