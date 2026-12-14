// Package tinoleaf is an admin panel for Laravel Go applications. A panel is declared in Go (resources with
// typed columns, form fields, filters and policies, dashboard widgets); Tinoleaf serves it as JSON under the
// panel's path and the embedded React renderer draws it. The JSON is schema v1 of the tinovn/tinoleaf
// repository (schema/v1), the same for every Tinoleaf server language.
package tinoleaf

import (
	"bufio"
	"bytes"
	"embed"
	"fmt"
	"io/fs"
	"strings"

	laravel "go.laravel.com"

	"github.com/tinovn/tinoleaf/go/internal/commands"
)

// SchemaVersion is the version of the Tinoleaf schema this module emits and its embedded renderer reads.
const SchemaVersion = 1

// AssetNamespace is the namespace of the renderer's files: they are served under /vendor/tinoleaf/.
const AssetNamespace = "tinoleaf"

//go:embed dist
var dist embed.FS

// Assets returns the embedded renderer bundle: tinoleaf.js, tinoleaf.css, its fonts and BUILD.txt.
func Assets() fs.FS {
	files, err := fs.Sub(dist, "dist")
	if err != nil {
		panic(err) // dist is embedded at build time; fs.Sub only fails on an invalid name
	}
	return files
}

// Package installs Tinoleaf in a Laravel application: list it in laravel.Options.Packages.
type Package struct {
	panels []AnyPanel
}

// AnyPanel is a panel for any user type, as New takes it. Only *Panel implements it.
type AnyPanel interface {
	panelPath() string
	register(app *laravel.Registrar) error
}

// New returns the Tinoleaf package serving panels. With no panel it serves only the renderer bundle, so an
// application can install Tinoleaf before declaring its first panel.
func New(panels ...AnyPanel) *Package {
	return &Package{panels: panels}
}

// Register installs the package: it checks every panel (a mistake stops the application with a message
// saying how to fix it), serves the renderer bundle under /vendor/tinoleaf/ and each panel under its
// path. The framework may call it more than once; each call starts from the declarations again.
func (p *Package) Register(app *laravel.Registrar) error {
	files := Assets()
	if err := checkRendererSchema(files); err != nil {
		return err
	}
	paths := map[string]bool{}
	for _, panel := range p.panels {
		if paths[panel.panelPath()] {
			return fmt.Errorf("Tinoleaf: two panels use the path `%s`.", panel.panelPath())
		}
		paths[panel.panelPath()] = true
		if err := panel.register(app); err != nil {
			return err
		}
	}
	app.Assets(AssetNamespace, files)
	// The commands are there before any panel exists: tinoleaf:install writes the first one.
	app.Commands(&commands.Install{}, &commands.MakeResource{})
	return nil
}

// checkRendererSchema stops the application when the embedded renderer reads another schema version.
func checkRendererSchema(files fs.FS) error {
	build, err := fs.ReadFile(files, "BUILD.txt")
	if err != nil {
		return fmt.Errorf("tinoleaf: the embedded renderer has no BUILD.txt: %w", err)
	}
	want := fmt.Sprintf("schema %d", SchemaVersion)
	lines := bufio.NewScanner(bytes.NewReader(build))
	for lines.Scan() {
		if line := strings.TrimSpace(lines.Text()); strings.HasPrefix(line, "schema ") {
			if line != want {
				return fmt.Errorf("tinoleaf: the embedded renderer reads %q, this module emits %q", line, want)
			}
			return nil
		}
	}
	return fmt.Errorf("tinoleaf: the embedded renderer's BUILD.txt names no schema version")
}
