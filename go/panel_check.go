package tinoleaf

import (
	"fmt"
	"reflect"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/tinovn/tinoleaf/go/schema"
)

// check compiles the panel's resources and checks what types cannot, once, when the app boots: Access is
// set, the path and slugs are valid and unique, each model has one resource, every relationship points to a
// model with a resource in this panel, page sizes and form columns are allowed, relationship columns are
// neither sortable nor searchable and searchable columns have plain names (0.1.0). A mistake stops the app
// with a message saying how to fix it, instead of failing on a request later.
func (p *Panel[U]) check() ([]resourceRuntime[U], error) {
	fail := func(format string, args ...any) error {
		return fmt.Errorf("Tinoleaf panel `%s`: %s", p.id, fmt.Sprintf(format, args...))
	}
	if p.access == nil {
		return nil, fail("no Access(..). Add .Access(policies.ViewAdminPanel): it decides who may use the panel.")
	}
	if !validPath(p.path) {
		return nil, fail("path `%s` must look like `/admin` (lowercase letters, digits, `-`, `_`).", p.path)
	}
	if p.assetPrefix != "" && !validAssetPrefix(p.assetPrefix) {
		return nil, fail("asset prefix `%s` must start with `/`, not end with `/`, and contain no `?`, `#`, `\"`, `\\`, `//` or whitespace.", p.assetPrefix)
	}
	if len(p.demoLogins) > 5 {
		return nil, fail("%d demo logins; at most 5.", len(p.demoLogins))
	}
	for _, login := range p.demoLogins {
		if strings.TrimSpace(login.Label) == "" || utf8.RuneCountInString(login.Label) > 60 {
			return nil, fail("each demo login needs a label of 1 to 60 characters.")
		}
		if strings.TrimSpace(login.Email) == "" || login.Password == "" {
			return nil, fail("demo login `%s` needs an email and a password.", login.Label)
		}
	}
	if _, err := time.LoadLocation(p.timezone); err != nil {
		return nil, fail("time zone `%s` is not an IANA name such as Asia/Ho_Chi_Minh.", p.timezone)
	}
	if p.locale != Vi && p.locale != En {
		return nil, fail("locale `%s` must be tinoleaf.Vi or tinoleaf.En.", p.locale)
	}
	slugs := map[string]bool{}
	models := map[reflect.Type]bool{}
	for _, r := range p.resources() {
		slug := r.slug()
		if !validSlug(slug) {
			return nil, fail("slug `%s` must use lowercase letters, digits and `-`.", slug)
		}
		if slugs[slug] {
			return nil, fail("two resources use the slug `%s`.", slug)
		}
		slugs[slug] = true
		// Related titles and choices are found by model, so a model has one resource (0.1.0).
		if models[r.modelType()] {
			return nil, fail("two resources use the model `%s`; 0.1.0 has one resource per model.", r.modelType())
		}
		models[r.modelType()] = true
	}
	var out []resourceRuntime[U]
	for _, r := range p.resources() {
		rt, err := r.compile(p)
		if err != nil {
			return nil, fail("%v", err)
		}
		m := rt.meta()
		if len(m.table.columns) == 0 {
			return nil, fail("`%s` table has no column. Add at least one: NewTable().Column(tinoleaf.NewTextColumn(&p.Name)).", m.slug)
		}
		if m.form != nil {
			if len(m.form.schema.Sections) == 0 {
				return nil, fail("`%s` form has no field. Add at least one: NewForm().Field(tinoleaf.NewTextInput(&p.Name)).", m.slug)
			}
			for i, s := range m.form.schema.Sections {
				if len(s.Fields) == 0 {
					return nil, fail("`%s` form: section %d (%q) has no field.", m.slug, i+1, s.Title)
				}
			}
		}
		if t := m.table.schema.PerPage; t != 0 && !slices.Contains([]int{10, 25, 50, 100}, t) {
			return nil, fail("`%s` table: PerPage(%d) must be 10, 25, 50 or 100.", m.slug, t)
		}
		if m.form != nil && m.form.schema.Columns != 0 && m.form.schema.Columns != 1 && m.form.schema.Columns != 2 {
			return nil, fail("`%s` form: Columns(%d) must be 1 or 2.", m.slug, m.form.schema.Columns)
		}
		if m.infolist != nil {
			if cols := m.infolist.schema.Columns; cols != 0 && (cols < 1 || cols > 3) {
				return nil, fail("`%s` infolist: Columns(%d) must be 1, 2 or 3.", m.slug, cols)
			}
			for i, s := range m.infolist.schema.Sections {
				if len(s.Entries) == 0 {
					return nil, fail("`%s` infolist: section %d (%q) has no entry.", m.slug, i+1, s.Title)
				}
				if s.Columns != 0 && (s.Columns < 1 || s.Columns > 3) {
					return nil, fail("`%s` infolist: section %d (%q) Columns(%d) must be 1, 2 or 3.", m.slug, i+1, s.Title, s.Columns)
				}
			}
		}
		if slices.Contains(m.table.schema.Actions, schema.RowAction{Type: schema.RowActionView}) &&
			(m.infolist == nil || len(m.infolist.entries) == 0) {
			return nil, fail("`%s` table uses ViewAction, but the resource has no Infolist. Set Infolist: func(p *M) *tinoleaf.Infolist with at least one entry.", m.slug)
		}
		var relations []*compiledRelation
		for _, c := range m.table.columns {
			if c.searchable && !plainIdentifier(c.source.Name) {
				return nil, fail("`%s` table: the searchable column `%s` must have a plain name (letters, digits, `_`).", m.slug, c.source.Name)
			}
			if c.relation != nil && (c.sortable || c.searchable) {
				return nil, fail("`%s` table: the relationship column `%s` cannot be sortable or searchable in 0.1.0.", m.slug, c.name)
			}
			relations = append(relations, c.relation)
		}
		for _, f := range m.table.filters {
			relations = append(relations, f.relation)
		}
		if m.form != nil {
			for _, f := range m.form.fields {
				relations = append(relations, f.relation)
			}
		}
		if m.infolist != nil {
			for _, e := range m.infolist.entries {
				relations = append(relations, e.relation)
			}
		}
		for _, rel := range relations {
			if rel != nil && !models[rel.target.Type] {
				return nil, fail("`%s` uses a relationship to `%s`, but the panel has no resource for `%s`. Add one with .Resource(..): its Query and policies decide which records the relationship may show.",
					m.slug, rel.target.Type, rel.target.Type)
			}
		}
		out = append(out, rt)
	}
	if err := p.checkWidgets(out); err != nil {
		return nil, err
	}
	return out, nil
}

func validPath(path string) bool {
	if len(path) < 2 || path[0] != '/' {
		return false
	}
	segment := 0
	for i := 1; i <= len(path); i++ {
		if i == len(path) || path[i] == '/' {
			if segment == 0 {
				return false
			}
			segment = 0
			continue
		}
		b := path[i]
		if !(b >= 'a' && b <= 'z' || b >= '0' && b <= '9' || b == '-' || b == '_') {
			return false
		}
		segment++
	}
	return true
}

func validAssetPrefix(prefix string) bool {
	if !strings.HasPrefix(prefix, "/") || strings.HasSuffix(prefix, "/") ||
		strings.Contains(prefix, "//") || strings.Contains(prefix, `\`) {
		return false
	}
	for _, r := range prefix {
		if unicode.IsSpace(r) || unicode.IsControl(r) || r == '?' || r == '#' || r == '"' {
			return false
		}
	}
	return true
}

func validSlug(slug string) bool {
	if slug == "" || len(slug) > 64 || slug[0] == '-' {
		return false
	}
	for i := range len(slug) {
		b := slug[i]
		if !(b >= 'a' && b <= 'z' || b >= '0' && b <= '9' || b == '-') {
			return false
		}
	}
	return true
}

func plainIdentifier(name string) bool {
	if name == "" {
		return false
	}
	for i := range len(name) {
		b := name[i]
		if !(b >= 'a' && b <= 'z' || b >= 'A' && b <= 'Z' || b >= '0' && b <= '9' || b == '_') {
			return false
		}
	}
	return true
}
