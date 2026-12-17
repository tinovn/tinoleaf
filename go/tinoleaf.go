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
	panels     []AnyPanel
	totpCipher TOTPSecretCipher
}

// AnyPanel is a panel for any user type, as New takes it. Only *Panel implements it.
type AnyPanel interface {
	panelID() string
	panelPath() string
	setTOTPCipher(cipher TOTPSecretCipher)
	register(app *laravel.Registrar, all []AnyPanel) error
}

// New returns the Tinoleaf package serving panels. With no panel it serves only the renderer bundle, so an
// application can install Tinoleaf before declaring its first panel. Several panels may share one user
// type, each with its own path and Access:
//
//	tinoleaf.New(admin.Panel(), warehouse.Panel())
func New(panels ...AnyPanel) *Package {
	return &Package{panels: panels}
}

// TOTPCipher encrypts the TOTP secrets of two-step sign-in with cipher instead of APP_KEY, for every panel of
// the application (one user keeps one secret whichever panel they sign in to): see TOTPSecretCipher.
// Secrets stored before keep working only if cipher can still decrypt them.
//
//	tinoleaf.New(admin.Panel()).TOTPCipher(vaultCipher{})
func (p *Package) TOTPCipher(cipher TOTPSecretCipher) *Package {
	p.totpCipher = cipher
	return p
}

// Register installs the package: it checks every panel (a mistake stops the application with a message
// saying how to fix it), serves the renderer bundle under /vendor/tinoleaf/ and each panel under its
// path. Two panels may not share an id or a path, and one panel's path may not be inside another's (such
// as /admin and /admin/stock). The framework may call it more than once; each call starts from the
// declarations again.
func (p *Package) Register(app *laravel.Registrar) error {
	files := Assets()
	if err := checkRendererSchema(files); err != nil {
		return err
	}
	for i, panel := range p.panels {
		for _, other := range p.panels[:i] {
			if panel.panelPath() == other.panelPath() {
				return fmt.Errorf("Tinoleaf: two panels use the path `%s`.", panel.panelPath())
			}
			if panel.panelID() == other.panelID() {
				return fmt.Errorf("Tinoleaf: two panels use the id `%s`; give each panel its own id.", panel.panelID())
			}
			if inside(panel.panelPath(), other.panelPath()) || inside(other.panelPath(), panel.panelPath()) {
				return fmt.Errorf("Tinoleaf: the panels at `%s` and `%s` are nested; put panels side by side, such as `/admin` and `/warehouse`.", other.panelPath(), panel.panelPath())
			}
		}
	}
	for _, panel := range p.panels {
		panel.setTOTPCipher(p.totpCipher)
		if err := panel.register(app, p.panels); err != nil {
			return err
		}
	}
	app.Assets(AssetNamespace, files)
	// The commands are there before any panel exists: tinoleaf:install writes the first one.
	app.Commands(&commands.Install{}, &commands.MakeResource{}, &pruneUploads{}, &resetTwoFactor{})
	return nil
}

// inside reports whether path is below parent, segment by segment: /admin/stock is inside /admin,
// /administration is not.
func inside(path, parent string) bool {
	rest, ok := strings.CutPrefix(path, parent)
	return ok && strings.HasPrefix(rest, "/")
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
