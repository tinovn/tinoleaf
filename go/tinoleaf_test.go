package tinoleaf_test

import (
	"io/fs"
	"testing"
	"testing/fstest"

	laravel "go.laravel.com"
	"go.laravel.com/laraveltest"

	tinoleaf "github.com/tinovn/tinoleaf/go"
)

func TestTheRendererBundleIsEmbedded(t *testing.T) {
	for _, name := range []string{"tinoleaf.js", "tinoleaf.css", "BUILD.txt"} {
		if _, err := fs.Stat(tinoleaf.Assets(), name); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
	if err := fstest.TestFS(tinoleaf.Assets(), "tinoleaf.js", "tinoleaf.css"); err != nil {
		t.Fatal(err)
	}
}

func TestTheRendererIsServedUnderVendorTinoleaf(t *testing.T) {
	client := laraveltest.New(t, laravel.Options{Packages: []laravel.Package{tinoleaf.New()}})
	client.Get("/vendor/tinoleaf/tinoleaf.js").AssertOK()
	client.Get("/vendor/tinoleaf/tinoleaf.css").AssertOK()
}
