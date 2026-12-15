package tinoleaf_test

// _uploads and _files: a file is read from its bytes, staged for the user who sent it, saved on a record
// only from that user's staging or the record's own paths, and sent back only to users who may view the
// record, with headers that keep it from running.

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/schema"
	"go.laravel.com/validation"
	"go.laravel.com/webtest"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type Album struct {
	ID        int64             `json:"id"`
	Title     string            `json:"title"`
	Cover     *string           `json:"cover"`
	Scans     db.JSON[[]string] `json:"scans"`
	OwnerID   int64             `json:"owner_id"`
	CreatedAt time.Time         `json:"created_at"`
	UpdatedAt time.Time         `json:"updated_at"`
}

type albumInput struct {
	Title validation.Sometimes[string]   `json:"title"`
	Cover validation.Sometimes[*string]  `json:"cover"`
	Scans validation.Sometimes[[]string] `json:"scans"`
}

func createAlbums(ctx context.Context) error {
	return schema.Create(ctx, "albums", func(t *schema.Blueprint) {
		t.ID()
		t.String("title")
		t.String("cover").Nullable()
		t.JSON("scans").Default("[]")
		t.BigInteger("owner_id")
		t.Timestamps()
	})
}

// albumResource: each user sees only their own albums; only owner and other add one, viewer lists none.
func albumResource() *tinoleaf.Resource[Album, User] {
	allow := func(context.Context, *User) error { return nil }
	return &tinoleaf.Resource[Album, User]{
		Slug:        "albums",
		Icon:        tinoschema.IconCube,
		Label:       "album",
		PluralLabel: "Album",
		Table: func(a *Album) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&a.Title).Label("Tên")).
				Column(tinoleaf.NewImageColumn(&a.Cover).Label("Bìa"))
		},
		Form: func(a *Album) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&a.Title).Label("Tên").Required()).
				Field(tinoleaf.NewFileUpload(&a.Cover).Label("Bìa").Image().MaxKB(64)).
				Field(tinoleaf.NewFileUpload(&a.Scans).Label("Bản quét").Multiple().MaxFiles(2).
					AcceptedTypes("application/pdf", "image/png").Directory("albums/scans"))
		},
		Query: func(_ context.Context, u *User) *model.Builder[Album] {
			return model.Query[Album]().Where("owner_id", "=", u.ID)
		},
		CanViewAny: func(_ context.Context, u *User) error { return auth.Allow(u.Name != "viewer") },
		CanView:    func(*Album) auth.Ability[User] { return allow },
		CanCreate:  func(_ context.Context, u *User) error { return auth.Allow(u.Name == "owner" || u.Name == "other") },
		CanUpdate: func(a *Album) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(a.OwnerID == u.ID) }
		},
		CanDelete: func(*Album) auth.Ability[User] { return allow },
		Create: tinoleaf.CreateWith(func(ctx context.Context, u *User, in albumInput) (*Album, error) {
			album := &Album{Title: in.Title.Value, Cover: in.Cover.Value, Scans: db.JSON[[]string]{V: in.Scans.Value}, OwnerID: u.ID}
			return album, model.Create(ctx, album)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, a *Album, in albumInput) error {
			if in.Title.Present {
				a.Title = in.Title.Value
			}
			if in.Cover.Present {
				a.Cover = in.Cover.Value
			}
			if in.Scans.Present {
				a.Scans = db.JSON[[]string]{V: in.Scans.Value}
			}
			return model.Save(ctx, a)
		}),
	}
}

type albumShop struct {
	c                    *laraveltest.Client
	owner, other, viewer *laraveltest.Client
	ownerUser            *User
}

func newAlbumShop(t *testing.T) albumShop {
	t.Helper()
	c := newApp(t, adminPanel().Resource(albumResource()))
	person := func(email, name string, admin bool) *User {
		u := makeUser(t, c, email, admin, false)
		u.Name = name
		if err := model.Save(c.Context(), u); err != nil {
			t.Fatal(err)
		}
		return u
	}
	owner := person("owner@example.vn", "owner", true)
	return albumShop{
		c: c, ownerUser: owner,
		owner:  c.ActingAs(owner),
		other:  c.ActingAs(person("other@example.vn", "other", true)),
		viewer: c.ActingAs(person("viewer@example.vn", "viewer", true)),
	}
}

// pngOf is a PNG header of width × height: enough for the type and size checks.
func pngOf(width, height uint32) []byte {
	b := []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR")
	b = binary.BigEndian.AppendUint32(b, width)
	b = binary.BigEndian.AppendUint32(b, height)
	return append(b, 8, 6, 0, 0, 0, 0, 0, 0, 0)
}

const pdfFile = "%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n"

func stageFile(as *laraveltest.Client, path string, content []byte, name string) *webtest.Response {
	return as.WithHeader("Accept", "application/json").Upload(path, nil, webtest.File{Field: "file", Name: name, Content: content})
}

func staged(t *testing.T, as *laraveltest.Client, field string, content []byte) string {
	t.Helper()
	res := stageFile(as, "/admin/_uploads/albums/"+field, content, "a.png").AssertOK()
	var item tinoschema.FileItem
	if err := json.Unmarshal([]byte(res.Body), &item); err != nil {
		t.Fatal(err)
	}
	return item.Value
}

func fetch(as *laraveltest.Client, path string) *webtest.Response {
	return as.WithHeader("Accept", "application/json").Get(path)
}

func savedKey(t *testing.T, res *webtest.Response) string {
	t.Helper()
	var saved tinoschema.Saved
	if err := json.Unmarshal([]byte(res.Body), &saved); err != nil {
		t.Fatal(err)
	}
	return saved.Key
}

func recordOf(t *testing.T, as *laraveltest.Client, key string) tinoschema.Record {
	t.Helper()
	res := fetch(as, "/admin/_records/albums/"+key).AssertOK()
	assertSchema(t, "Record", res.Body)
	var record tinoschema.Record
	if err := json.Unmarshal([]byte(res.Body), &record); err != nil {
		t.Fatal(err)
	}
	return record
}

func coverOf(t *testing.T, record tinoschema.Record) string {
	t.Helper()
	s, ok := record.Data["cover"].AsScalar()
	if !ok || s.IsNull() {
		t.Fatalf("no cover: %+v", record.Data)
	}
	var path string
	if err := json.Unmarshal([]byte(mustJSON(t, s)), &path); err != nil {
		t.Fatal(err)
	}
	return path
}

func mustJSON(t *testing.T, v any) string {
	t.Helper()
	b, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func TestAnImageGoesThroughStagingToTheRecordAndBack(t *testing.T) {
	s := newAlbumShop(t)
	disk := s.c.Disk("local")
	res := stageFile(s.owner, "/admin/_uploads/albums/cover", pngOf(640, 480), "bìa \"mới\".png").AssertOK()
	assertSchema(t, "FileItem", res.Body)
	var item tinoschema.FileItem
	if err := json.Unmarshal([]byte(res.Body), &item); err != nil {
		t.Fatal(err)
	}
	id, ok := strings.CutPrefix(item.Value, "upload:")
	if !ok || len(id) != 32 || item.URL != "/admin/_uploads/"+id || item.MIME != "image/png" {
		t.Fatalf("staged %+v", item)
	}

	preview := fetch(s.owner, item.URL).AssertOK().
		AssertHeader("Content-Type", "image/png").
		AssertHeader("X-Content-Type-Options", "nosniff")
	if !strings.Contains(preview.Header.Get("Content-Security-Policy"), "sandbox") || !strings.HasPrefix(preview.Header.Get("Content-Disposition"), "inline") {
		t.Fatalf("preview headers %v", preview.Header)
	}

	key := savedKey(t, s.owner.PostJSON("/admin/_records/albums", map[string]any{"title": "Tết", "cover": item.Value}).AssertCreated())
	record := recordOf(t, s.owner, key)
	path := coverOf(t, record)
	if !strings.HasPrefix(path, "tinoleaf/albums/cover/") || !strings.HasSuffix(path, ".png") {
		t.Fatalf("path %q", path)
	}
	url := "/admin/_files/albums/" + key + "/cover"
	if files := record.Files["cover"]; len(files) != 1 || files[0].URL != url || files[0].Value != path {
		t.Fatalf("files %+v", record.Files)
	}
	file := fetch(s.owner, url).AssertOK()
	if file.Body != string(pngOf(640, 480)) || !strings.HasPrefix(file.Header.Get("Content-Disposition"), "inline") ||
		!strings.Contains(file.Header.Get("Content-Security-Policy"), "sandbox") {
		t.Fatalf("file %q %v", file.Body, file.Header)
	}
	disk.AssertExists(path)
	// The staged copy and its note are gone, so the id cannot be used twice.
	disk.AssertMissing("tinoleaf-staging/" + id)
	fetch(s.owner, item.URL).AssertNotFound()

	rows := fetch(s.owner, "/admin/_rows/albums").AssertOK()
	rows.AssertJSONPath("data.0.media.cover", url)
	rows.AssertJSONPath("data.0.cover", path)
}

func TestScriptsAndDisguisesAreRefused(t *testing.T) {
	s := newAlbumShop(t)
	cover := "/admin/_uploads/albums/cover"
	svg := []byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`)
	stageFile(s.owner, cover, svg, "avatar.png").AssertStatus(415)
	stageFile(s.owner, "/admin/_uploads/albums/scans", svg, "scan.pdf").AssertStatus(415)
	stageFile(s.owner, cover, []byte("<!DOCTYPE html><html><body><script>alert(1)</script></body></html>"), "a.png").AssertStatus(415)
	stageFile(s.owner, cover, []byte(pdfFile), "a.png").AssertStatus(415)
	stageFile(s.owner, cover, append(pngOf(10, 10), make([]byte, 70*1024)...), "a.png").AssertStatus(413)
	stageFile(s.owner, cover, pngOf(9000, 10), "a.png").AssertStatus(422).AssertJSONPathWhere[[]any]("errors.file", func(v []any) bool { return len(v) > 0 })
	s.owner.WithHeader("Accept", "application/json").
		Upload(cover, nil, webtest.File{Field: "other", Name: "a.png", Content: pngOf(1, 1)}).AssertStatus(422)
	stageFile(s.owner, "/admin/_uploads/albums/title", pngOf(1, 1), "a.png").AssertNotFound()
	stageFile(s.owner, "/admin/_uploads/nope/cover", pngOf(1, 1), "a.png").AssertNotFound()
}

func TestARecordTakesOnlyItsUsersStagingOrItsOwnPaths(t *testing.T) {
	s := newAlbumShop(t)
	theirs := staged(t, s.other, "cover", pngOf(1, 1))
	scan := staged(t, s.owner, "scans", pngOf(1, 1))
	mine := staged(t, s.owner, "cover", pngOf(2, 2))
	theirKey := savedKey(t, s.other.PostJSON("/admin/_records/albums", map[string]any{"title": "B", "cover": theirs}).AssertCreated())
	theirPath := coverOf(t, recordOf(t, s.other, theirKey))

	for _, cover := range []any{theirs, scan, "upload:00000000000000000000000000000000", "../../.env", theirPath, []any{mine}, 12} {
		s.owner.PostJSON("/admin/_records/albums", map[string]any{"title": "A", "cover": cover}).
			AssertStatus(422).AssertJSONPathWhere[[]any]("errors.cover", func(v []any) bool { return len(v) > 0 })
	}
	tooMany := []any{scan, staged(t, s.owner, "scans", pngOf(1, 1)), staged(t, s.owner, "scans", pngOf(1, 1))}
	s.owner.PostJSON("/admin/_records/albums", map[string]any{"title": "A", "scans": tooMany}).AssertStatus(422)
	s.c.AssertDatabaseCount("albums", 1)

	// The refused uploads are still the owner's to use.
	key := savedKey(t, s.owner.PostJSON("/admin/_records/albums", map[string]any{"title": "A", "cover": mine}).AssertCreated())
	path := coverOf(t, recordOf(t, s.owner, key))
	// Keeping the record's own path is fine; another record's path is not.
	s.owner.PatchJSON("/admin/_records/albums/"+key, map[string]any{"title": "A2", "cover": path}).AssertOK()
	s.owner.PatchJSON("/admin/_records/albums/"+key, map[string]any{"cover": theirPath}).AssertStatus(422)
}

func TestFilesFollowTheRecordPolicy(t *testing.T) {
	s := newAlbumShop(t)
	cover := staged(t, s.owner, "cover", pngOf(1, 1))
	fetch(s.other, "/admin/_uploads/"+strings.TrimPrefix(cover, "upload:")).AssertNotFound()
	key := savedKey(t, s.owner.PostJSON("/admin/_records/albums", map[string]any{"title": "A", "cover": cover}).AssertCreated())
	url := "/admin/_files/albums/" + key + "/cover"
	fetch(s.owner, url).AssertOK()
	fetch(s.other, url).AssertNotFound()
	fetch(s.viewer, url).AssertForbidden()
	fetch(s.owner, url+"?index=1").AssertNotFound()
	fetch(s.owner, "/admin/_files/albums/"+key+"/title").AssertNotFound()
	fetch(s.c, url).AssertUnauthorized()

	// A path the app or an import wrote is never sent, even on the record.
	if err := s.c.Disk("local").Put(s.c.Context(), "tinoleaf/x.png", pngOf(1, 1)); err != nil {
		t.Fatal(err)
	}
	for _, odd := range []string{"tinoleaf/albums/cover/../../../.env", "tinoleaf/albums/cover/" + strings.Repeat("A", 40) + ".png/../../x.png"} {
		album := Album{Title: "Lạ", Cover: &odd, OwnerID: s.ownerUser.ID}
		if err := model.Create(s.c.Context(), &album); err != nil {
			t.Fatal(err)
		}
		fetch(s.owner, fmt.Sprintf("/admin/_files/albums/%d/cover", album.ID)).AssertNotFound()
	}

	// Uploading needs create, or update of the named record.
	stageFile(s.viewer, "/admin/_uploads/albums/cover", pngOf(1, 1), "a.png").AssertForbidden()
	staff := s.c.ActingAs(makeUser(t, s.c, "staff@example.vn", true, false))
	stageFile(staff, "/admin/_uploads/albums/cover", pngOf(1, 1), "a.png").AssertForbidden()
	stageFile(s.other, "/admin/_uploads/albums/cover?record="+key, pngOf(1, 1), "a.png").AssertNotFound()
	stageFile(s.owner, "/admin/_uploads/albums/cover?record="+key, pngOf(1, 1), "a.png").AssertOK()
}

func TestDocumentsDownloadAndOldFilesGo(t *testing.T) {
	s := newAlbumShop(t)
	disk := s.c.Disk("local")
	pdf := stageFile(s.owner, "/admin/_uploads/albums/scans", []byte(pdfFile), "hoá đơn.pdf").AssertOK()
	var pdfItem tinoschema.FileItem
	if err := json.Unmarshal([]byte(pdf.Body), &pdfItem); err != nil {
		t.Fatal(err)
	}
	if got := fetch(s.owner, pdfItem.URL).AssertOK().Header.Get("Content-Disposition"); !strings.HasPrefix(got, "attachment") ||
		!strings.Contains(got, "filename*=UTF-8''ho%C3%A1%20%C4%91%C6%A1n.pdf") {
		t.Fatalf("staged disposition %q", got)
	}
	image := staged(t, s.owner, "scans", pngOf(3, 3))
	cover := staged(t, s.owner, "cover", pngOf(1, 1))
	key := savedKey(t, s.owner.PostJSON("/admin/_records/albums", map[string]any{"title": "A", "cover": cover, "scans": []string{pdfItem.Value, image}}).AssertCreated())
	record := recordOf(t, s.owner, key)
	scans, _ := record.Data["scans"].AsStrings()
	if len(scans) != 2 || !strings.HasPrefix(scans[0], "albums/scans/") || !strings.HasSuffix(scans[0], ".pdf") {
		t.Fatalf("scans %v", scans)
	}
	if got := record.Files["scans"][1].URL; got != "/admin/_files/albums/"+key+"/scans?index=1" {
		t.Fatalf("url %q", got)
	}

	download := fetch(s.owner, "/admin/_files/albums/"+key+"/scans").AssertOK().
		AssertHeader("Content-Type", "application/pdf").
		AssertHeader("X-Content-Type-Options", "nosniff")
	if !strings.HasPrefix(download.Header.Get("Content-Disposition"), "attachment") {
		t.Fatalf("disposition %q", download.Header.Get("Content-Disposition"))
	}
	shown := fetch(s.owner, "/admin/_files/albums/"+key+"/scans?index=1").AssertOK()
	if !strings.HasPrefix(shown.Header.Get("Content-Disposition"), "inline") {
		t.Fatalf("disposition %q", shown.Header.Get("Content-Disposition"))
	}
	fetch(s.owner, "/admin/_files/albums/"+key+"/scans?index=2").AssertNotFound()

	// Dropping a scan and replacing the cover removes those files once the record is saved.
	oldCover := coverOf(t, record)
	newCover := staged(t, s.owner, "cover", pngOf(4, 4))
	s.owner.PatchJSON("/admin/_records/albums/"+key, map[string]any{"cover": newCover, "scans": []string{scans[1]}}).AssertOK()
	disk.AssertMissing(oldCover).AssertMissing(scans[0]).AssertExists(scans[1])

	// Deleting the record for good removes its files.
	coverNow := coverOf(t, recordOf(t, s.owner, key))
	s.owner.DeleteJSON("/admin/_records/albums/" + key).AssertNoContent()
	disk.AssertMissing(coverNow).AssertMissing(scans[1])
}

func TestStagedFilesNoRecordTookArePruned(t *testing.T) {
	s := newAlbumShop(t)
	disk := s.c.Disk("local")
	fresh := strings.TrimPrefix(staged(t, s.owner, "cover", pngOf(1, 1)), "upload:")
	old := "tinoleaf-staging/" + strings.Repeat("B", 32)
	ctx := s.c.Context()
	if err := disk.Put(ctx, old, pngOf(1, 1)); err != nil {
		t.Fatal(err)
	}
	if err := disk.Put(ctx, old+".json", []byte(fmt.Sprintf(`{"at":%d}`, time.Now().Add(-7*time.Hour).Unix()))); err != nil {
		t.Fatal(err)
	}

	s.c.Command("tinoleaf:prune-uploads --hours=1").AssertFailed().AssertErrorOutputContains("--hours")
	s.c.Command("tinoleaf:prune-uploads").AssertSuccessful()
	disk.AssertMissing(old).AssertMissing(old + ".json").
		AssertExists("tinoleaf-staging/" + fresh).AssertExists("tinoleaf-staging/" + fresh + ".json")
}
