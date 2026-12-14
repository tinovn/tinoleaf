// Package commands holds tinoleaf:install and make:tinoleaf-resource, which write a panel, policies and
// resources into a Laravel Go application. They never overwrite a file and never edit one of the app: a
// file that exists is left alone and what the command would write is printed, as are the lines to add to
// the app's own files.
package commands

import (
	"bytes"
	"embed"
	"errors"
	"fmt"
	"go/format"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"text/template"

	"go.laravel.com/console"
)

//go:embed templates/*.tmpl
var templateFiles embed.FS

var templates = template.Must(template.New("").Funcs(template.FuncMap{
	"quote": func(s string) string { return fmt.Sprintf("%q", s) },
}).ParseFS(templateFiles, "templates/*.tmpl"))

// render fills a template and formats the Go source it makes.
func render(name string, data any) (string, error) {
	var out bytes.Buffer
	if err := templates.ExecuteTemplate(&out, name, data); err != nil {
		return "", err
	}
	formatted, err := format.Source(out.Bytes())
	if err != nil {
		return "", fmt.Errorf("tinoleaf: %s does not format: %w\n%s", name, err, out.String())
	}
	return string(formatted), nil
}

// writeNew writes contents to relative under base unless something is already there, a dangling link
// included (O_EXCL at the moment of writing). A file that exists is left alone and the contents are
// printed. It reports whether the file was written.
func writeNew(c *console.Console, lang Lang, base, relative, contents string) (bool, error) {
	path := filepath.Join(base, filepath.FromSlash(relative))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return false, err
	}
	f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if errors.Is(err, fs.ErrExist) {
		c.Warn(lang.pick(relative+" đã có, không ghi đè. Nội dung lệnh định ghi:", relative+" exists and was not overwritten. What the command would write:"))
		c.Line(strings.TrimRight(contents, "\n"))
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if _, err := f.WriteString(contents); err != nil {
		f.Close()
		return false, err
	}
	if err := f.Close(); err != nil {
		return false, err
	}
	c.Success(lang.pick("Đã tạo "+relative, "Created "+relative))
	return true, nil
}

// modulePath is the module line of the app's go.mod: imports of generated files start with it.
func modulePath(base string) (string, error) {
	data, err := os.ReadFile(filepath.Join(base, "go.mod"))
	if err != nil {
		return "", err
	}
	for line := range strings.Lines(string(data)) {
		if rest, ok := strings.CutPrefix(strings.TrimSpace(line), "module "); ok {
			return strings.Trim(strings.TrimSpace(rest), `"`), nil
		}
	}
	return "", errors.New("go.mod has no module line")
}

// validPanelPath is /admin: lowercase letters, digits, - and _ in each segment.
func validPanelPath(path string) bool {
	if len(path) < 2 || path[0] != '/' {
		return false
	}
	for _, segment := range strings.Split(path[1:], "/") {
		if segment == "" {
			return false
		}
		for _, c := range segment {
			if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-' || c == '_') {
				return false
			}
		}
	}
	return true
}
