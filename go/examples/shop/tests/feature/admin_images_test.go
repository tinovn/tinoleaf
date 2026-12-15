package feature_test

// Product images in Shop: upload a PNG through _uploads, save it on a product, read Row.media and
// _files, verify seeded images on the first two products, and verify 403/401 access checks.

import (
	"encoding/binary"
	json "encoding/json/v2"
	"fmt"
	"strings"
	"testing"

	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/webtest"

	tinoschema "github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/database/factories"
	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/tests"
)

func pngHeader(width, height uint32) []byte {
	b := []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR")
	b = binary.BigEndian.AppendUint32(b, width)
	b = binary.BigEndian.AppendUint32(b, height)
	return append(b, 8, 6, 0, 0, 0, 0, 0, 0, 0)
}

func TestAnAdminUploadsAProductPNGAndReadsItFromRowsAndFiles(t *testing.T) {
	c := tests.New(t, laraveltest.FakeDisk("local"))
	disk := c.Disk("local")
	boss := admin(c)
	as := c.ActingAs(&boss)
	cakes := category(t, c, "Bánh kem", "banh-kem")
	png := pngHeader(256, 256)

	staged := as.WithHeader("Accept", "application/json").
		Upload("/admin/_uploads/products/image_path", nil, webtest.File{
			Field: "file", Name: "banh-dau.png", Content: png,
		}).AssertOK()
	assertSchema(t, "FileItem", staged)
	var item tinoschema.FileItem
	if err := json.Unmarshal([]byte(staged.Body), &item); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(item.Value, "upload:") {
		t.Fatalf("staged value = %q, want upload: prefix", item.Value)
	}

	created := as.PostJSON("/admin/_records/products", map[string]any{
		"name":        "Bánh kem việt quất mới",
		"sku":         "BK-IMG-01",
		"price":       320_000,
		"category_id": cakes.ID,
		"image_path":  item.Value,
	}).AssertStatus(201)
	assertSchema(t, "Saved", created)
	var saved tinoschema.Saved
	if err := json.Unmarshal([]byte(created.Body), &saved); err != nil {
		t.Fatal(err)
	}

	rows := as.GetJSON("/admin/_rows/products?q=BK-IMG-01").AssertOK()
	assertSchema(t, "Rows", rows)
	wantURL := "/admin/_files/products/" + saved.Key + "/image_path"
	rows.AssertJSONPath("data.0.media.image_path", wantURL)

	var rowsBody struct {
		Data []struct {
			ImagePath string `json:"image_path"`
		} `json:"data"`
	}
	if err := json.Unmarshal([]byte(rows.Body), &rowsBody, json.RejectUnknownMembers(false)); err != nil {
		t.Fatal(err)
	}
	storedPath := rowsBody.Data[0].ImagePath
	if !strings.HasPrefix(storedPath, "products/") || !strings.HasSuffix(storedPath, ".png") {
		t.Fatalf("storedPath = %q", storedPath)
	}
	disk.AssertExists(storedPath)

	file := as.Get(wantURL).AssertOK().
		AssertHeader("Content-Type", "image/png").
		AssertHeader("X-Content-Type-Options", "nosniff")
	if !strings.Contains(file.Header.Get("Content-Security-Policy"), "sandbox") {
		t.Errorf("CSP = %q, want sandbox", file.Header.Get("Content-Security-Policy"))
	}
	if !strings.HasPrefix(file.Header.Get("Content-Disposition"), "inline") {
		t.Errorf("Content-Disposition = %q, want inline", file.Header.Get("Content-Disposition"))
	}
	if file.Body != string(png) {
		t.Errorf("file body length = %d, want %d", len(file.Body), len(png))
	}

	infolist := as.GetJSON("/admin/_infolist/products/" + saved.Key).AssertOK()
	assertSchema(t, "InfolistRecord", infolist)
	infolist.AssertJSONPath("data.image_path", storedPath)

	// The image column comes first; the title is the product name, as on the list.
	for _, page := range []string{"products/" + saved.Key, "products/" + saved.Key + "/edit"} {
		as.GetJSON("/admin/_schema?page="+page).AssertOK().AssertJSONPath("page.title", "Bánh kem việt quất mới")
	}
}

func TestCatalogSeederSetsReadableImagesOnTheFirstTwoProducts(t *testing.T) {
	c := tests.New(t, laraveltest.FakeDisk("local"))
	disk := c.Disk("local")
	boss := admin(c)
	as := c.ActingAs(&boss)
	c.Seed("catalog")

	for _, want := range []struct{ sku, name string }{
		{"BK-0142", "Bánh kem dâu 20 cm"},
		{"BK-0023", "Bánh kem socola 20 cm"},
	} {
		prod, err := model.Query[models.Product]().WhereEq("sku", want.sku).First(c.Context())
		if err != nil {
			t.Fatal(err)
		}
		if prod.Name != want.name {
			t.Errorf("sku %s name = %q, want %q", want.sku, prod.Name, want.name)
		}
		if prod.ImagePath == nil {
			t.Fatalf("sku %s missing image_path", want.sku)
		}
		path := *prod.ImagePath
		if !strings.HasPrefix(path, "products/") || !strings.HasSuffix(path, ".webp") {
			t.Fatalf("sku %s image_path = %q", want.sku, path)
		}
		disk.AssertExists(path)

		url := fmt.Sprintf("/admin/_files/products/%d/image_path", prod.ID)
		file := as.Get(url).AssertOK().
			AssertHeader("Content-Type", "image/webp").
			AssertHeader("X-Content-Type-Options", "nosniff")
		if len(file.Body) == 0 {
			t.Errorf("sku %s served empty image body", want.sku)
		}
	}

	third, err := model.Query[models.Product]().WhereEq("sku", "BK-0036").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	if third.ImagePath != nil {
		t.Errorf("BK-0036 image_path = %q, want nil", *third.ImagePath)
	}
}

func TestNonAdminGets403AndGuestGets401OnProductFiles(t *testing.T) {
	c := tests.New(t, laraveltest.FakeDisk("local"))
	c.Seed("catalog")

	cake, err := model.Query[models.Product]().WhereEq("sku", "BK-0142").First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	url := fmt.Sprintf("/admin/_files/products/%d/image_path", cake.ID)

	guest := c.GetJSON(url).AssertUnauthorized()
	assertSecurityHeaders(t, guest)

	user := c.Create(factories.User, func(u *models.User) {
		u.Email = "user@example.com"
		u.IsAdmin = false
	})
	forbidden := c.ActingAs(&user).GetJSON(url).AssertForbidden()
	assertSecurityHeaders(t, forbidden)
}
