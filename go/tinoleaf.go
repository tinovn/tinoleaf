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
type Package struct{}

// New returns the Tinoleaf package.
func New() *Package {
	return &Package{}
}

// Register installs the package: it serves the renderer bundle under /vendor/tinoleaf/.
func (p *Package) Register(app *laravel.Registrar) error {
	files := Assets()
	if err := checkRendererSchema(files); err != nil {
		return err
	}
	app.Assets(AssetNamespace, files)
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
