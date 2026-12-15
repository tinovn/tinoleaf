package tinoleaf

// _uploads and _files (schema/v1/http-contract.md §4, §7): files of NewFileUpload fields.
//
// A file arrives in two steps. POST _uploads/{resource}/{field} checks the user may create (or, with
// ?record=, update that record), reads the type from the file's first bytes, and keeps the file in a
// staging folder of the field's disk under a random 32-character id, next to a note of who sent it for
// which panel, resource and field. The form then sends "upload:{id}"; saving the record copies the file
// to the field's folder under a new random name and the column gets that path. A value is either such an
// id, sent by this user for this field in the last two hours, or a path the record already holds:
// anything else is 422, so nobody points a record at a file of another record or of the disk.
//
// Files are sent back only through the panel: GET _uploads/{id} to the user who sent it, and
// GET _files/{resource}/{key}/{field} to a user who may view the record. Raster images are shown inline,
// every other type is downloaded; each answer has nosniff and a sandbox policy.

import (
	"cmp"
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"net/url"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/rate"
	"go.laravel.com/storage"
	"go.laravel.com/str"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

const (
	// stagingFolder is the folder of every disk where files wait for their record.
	stagingFolder = "tinoleaf-staging"
	// stagedFor is how long a staged file may wait.
	stagedFor = 2 * time.Hour
	// stagedIDLength is the length of a staged file's id; storedNameLength, of a stored file's name.
	stagedIDLength   = 32
	storedNameLength = 40
	// fileContentSecurityPolicy keeps a file from running anything, even opened on its own.
	fileContentSecurityPolicy = "sandbox; default-src 'none'"
)

// uploadLimit is per user: a form sends one request per file, so 30 in ten minutes is generous.
var uploadLimit = rate.Per(30, 10*time.Minute)

var (
	textChooseFile      = csvText{"Chọn một tệp.", "Choose a file."}
	textFileTooLarge    = csvText{"Tệp lớn hơn %d KB.", "The file is larger than %d KB."}
	textFileType        = csvText{"Loại tệp này không được nhận.", "This type of file is not accepted."}
	textImageUnreadable = csvText{"Không đọc được ảnh, hoặc ảnh lớn hơn 8192 × 8192 điểm ảnh.", "The image cannot be read, or it is larger than 8192 × 8192 pixels."}
	textFileRefused     = csvText{"Tệp không hợp lệ hoặc đã quá hạn; hãy tải lên lại.", "The file is not valid or has expired; upload it again."}
	textTooManyFiles    = csvText{"Tối đa %d tệp.", "At most %d files."}
)

// stagedNote is kept next to a staged file.
type stagedNote struct {
	Panel    string `json:"panel"`
	User     string `json:"user"`
	Resource string `json:"resource"`
	Field    string `json:"field"`
	MIME     string `json:"mime"`
	Name     string `json:"name"`
	Size     int64  `json:"size"`
	At       int64  `json:"at"`
}

func stagedPath(id string) string { return stagingFolder + "/" + id }

func notePath(id string) string { return stagingFolder + "/" + id + ".json" }

func alphanumeric(s string) bool {
	for _, c := range []byte(s) {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9') {
			return false
		}
	}
	return true
}

func fieldError(field, message string) error {
	return &web.InputError{Fields: validation.Errors{{Field: field, Messages: []string{message}}}}
}

// uploadField is the NewFileUpload field name of fields, nil for any other field.
func uploadField(fields []compiledField, name string) *compiledField {
	for i := range fields {
		if fields[i].name == name && fields[i].upload != nil {
			return &fields[i]
		}
	}
	return nil
}

// fileDirectory is the folder of a field's files: the declared one, else tinoleaf/{resource}/{field}.
func fileDirectory(f *compiledField, slug string) string {
	if f.upload.hasDirectory {
		return f.upload.directory
	}
	return "tinoleaf/" + slug + "/" + f.name
}

// ownedPath reports whether path is a file Tinoleaf kept for this field: in the field's folder, a
// 40-character random name and the extension of a type it keeps. Only such files are sent or removed,
// whatever a column holds (an import or the app may write any text there).
func ownedPath(f *compiledField, slug, path string) bool {
	name, ok := strings.CutPrefix(path, fileDirectory(f, slug)+"/")
	if !ok {
		return false
	}
	stem, ext, ok := strings.Cut(name, ".")
	return ok && len(stem) == storedNameLength && alphanumeric(stem) && alphanumeric(ext) && mimeOf(name) != ""
}

func diskOf(ctx context.Context, f *compiledField) *storage.Disk {
	return storage.From(ctx).Disk(f.upload.disk)
}

// storedPaths are the paths a record holds in a file column: none, one, or a list.
func storedPaths(v schema.FieldValue) []string {
	if s, ok := v.AsScalar(); ok {
		if s.IsNull() || scalarText(s) == "" {
			return nil
		}
		return []string{scalarText(s)}
	}
	items, _ := v.AsStrings()
	var out []string
	for _, item := range items {
		if item != "" {
			out = append(out, item)
		}
	}
	return out
}

// fileURL is the URL of the index-th file of field on a record.
func fileURL(panelPath, slug, key, field string, index int) string {
	u := fmt.Sprintf("%s/_files/%s/%s/%s", panelPath, slug, url.PathEscape(key), field)
	if index > 0 {
		u += "?index=" + strconv.Itoa(index)
	}
	return u
}

// recordFiles are each NewFileUpload field's files on record, with their URLs.
func (c *compiledResource[M, U]) recordFiles(panelPath, key string, record *M) map[string][]schema.FileItem {
	files := map[string][]schema.FileItem{}
	for i := range c.m.form.fields {
		f := &c.m.form.fields[i]
		if f.upload == nil {
			continue
		}
		for index, path := range c.filePaths(record, f) {
			files[f.name] = append(files[f.name], schema.FileItem{
				Value: path,
				URL:   fileURL(panelPath, c.m.slug, key, f.name, index),
				Name:  path[strings.LastIndexByte(path, '/')+1:],
				MIME:  mimeOf(path),
			})
		}
	}
	if len(files) == 0 {
		return nil
	}
	return files
}

// filePaths are the paths record holds in the column of file field f.
func (c *compiledResource[M, U]) filePaths(record *M, f *compiledField) []string {
	return storedPaths(fieldValue(reflect.ValueOf(record).Elem().FieldByIndex(f.source.Index)))
}

// mayUpload reports whether user may send files for a new record (key nil) or for record key; a key
// outside Query(user) is 404.
func (c *compiledResource[M, U]) mayUpload(ctx context.Context, user *U, key *string) (bool, error) {
	if key == nil {
		ok, err := c.canCreate(ctx, user)
		return ok && c.def.Create != nil, err
	}
	record, err := c.find(ctx, user, *key)
	if err != nil {
		return false, err
	}
	ok, err := allowed(ctx, user, c.def.CanUpdate(record))
	return ok && c.def.Update != nil, err
}

// storedFiles are the paths record key holds in field, when user may view the record.
func (c *compiledResource[M, U]) storedFiles(ctx context.Context, user *U, key string, f *compiledField) ([]string, error) {
	record, _, err := c.viewableRecord(ctx, user, key)
	if err != nil {
		return nil, err
	}
	return c.filePaths(record, f), nil
}

// stageUpload answers POST _uploads/{resource}/{field}[?record=].
func (p *Panel[U]) stageUpload(r *web.Request) *web.Response {
	res := p.findResource(r.PathValue("resource"))
	if res == nil || res.meta().form == nil {
		return web.Fail(errNotFound)
	}
	slug := res.meta().slug
	field := uploadField(res.meta().form.fields, r.PathValue("field"))
	if field == nil {
		return web.Fail(errNotFound)
	}
	user := auth.User[U](r)
	var query struct {
		Record *string `json:"record"`
	}
	if err := r.QueryInto(&query); err != nil {
		return web.Fail(err)
	}
	if ok, err := res.mayUpload(r, user, query.Record); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	userID := (*user).AuthIdentifier()
	if _, err := rate.Attempt(r, fmt.Sprintf("tinoleaf:%s:upload:%s", p.id, userID), uploadLimit); err != nil {
		return web.Fail(err)
	}

	locale := p.locale
	node := field.node.(schema.FileUploadField)
	var in struct {
		File *web.Upload `json:"file"`
	}
	if err := r.ValidateInto(&in); err != nil {
		return web.Fail(err)
	}
	if in.File == nil {
		return web.Fail(fieldError("file", textChooseFile.in(locale)))
	}
	if in.File.Size > int64(node.MaxKB)*1024 {
		return web.Fail(&web.Error{Status: http.StatusRequestEntityTooLarge, Message: textFileTooLarge.in(locale, node.MaxKB)})
	}
	// The type comes from the file's first bytes only.
	mime := in.File.ContentType()
	if !slices.Contains(node.Accept, mime) || refusedType(mime) != "" || node.Image && !slices.Contains(rasterImages, mime) {
		return web.Fail(&web.Error{Status: http.StatusUnsupportedMediaType, Message: textFileType.in(locale)})
	}
	if slices.Contains(rasterImages, mime) {
		file, err := in.File.Open()
		if err != nil {
			return web.Fail(err)
		}
		bytes, err := io.ReadAll(file)
		file.Close()
		if err != nil {
			return web.Fail(err)
		}
		if w, h, ok := imageSize(mime, bytes); !ok || w > maxImageSide || h > maxImageSide {
			return web.Fail(fieldError("file", textImageUnreadable.in(locale)))
		}
	}

	disk := diskOf(r, field)
	id := str.Random(stagedIDLength)
	if _, err := in.File.StoreAs(r, disk, stagingFolder, id); err != nil {
		return web.Fail(err)
	}
	note := stagedNote{
		Panel: p.id, User: userID, Resource: slug, Field: field.name, MIME: mime,
		Name: cleanFileName(in.File.Name), Size: in.File.Size, At: time.Now().Unix(),
	}
	body, err := json.Marshal(note)
	if err != nil {
		return web.Fail(err)
	}
	if err := disk.Put(r, notePath(id), body); err != nil {
		return web.Fail(err)
	}
	size := note.Size
	return web.JSON(schema.FileItem{Value: "upload:" + id, URL: p.path + "/_uploads/" + id, Name: note.Name, MIME: mime, Size: &size})
}

// cleanFileName is the name the user's file had, without control characters, at most 200 characters.
func cleanFileName(name string) string {
	var b strings.Builder
	n := 0
	for _, c := range name {
		if c < ' ' || c == 0x7f || n == 200 {
			continue
		}
		b.WriteRune(c)
		n++
	}
	return b.String()
}

// stagedNote is the note of a staged file the user sent to this panel less than two hours ago.
func (p *Panel[U]) stagedNote(ctx context.Context, disk *storage.Disk, id, userID string) (stagedNote, bool) {
	if len(id) != stagedIDLength || !alphanumeric(id) {
		return stagedNote{}, false
	}
	note, err := disk.JSON[stagedNote](ctx, notePath(id))
	if err != nil {
		return stagedNote{}, false
	}
	fresh := time.Since(time.Unix(note.At, 0)) < stagedFor
	return note, fresh && note.Panel == p.id && note.User == userID
}

// uploadDisks are the disks of every NewFileUpload field of the panel, once each.
func (p *Panel[U]) uploadDisks() []string {
	var disks []string
	for _, res := range p.runtime {
		if form := res.meta().form; form != nil {
			for _, f := range form.fields {
				if f.upload != nil && !slices.Contains(disks, f.upload.disk) {
					disks = append(disks, f.upload.disk)
				}
			}
		}
	}
	return disks
}

// showStaged answers GET _uploads/{id}: a staged file, to the user who sent it.
func (p *Panel[U]) showStaged(r *web.Request) *web.Response {
	id := r.PathValue("id")
	userID := (*auth.User[U](r)).AuthIdentifier()
	for _, name := range p.uploadDisks() {
		disk := storage.From(r).Disk(name)
		if note, ok := p.stagedNote(r, disk, id, userID); ok {
			return serveFile(r, disk, stagedPath(id), note.MIME, note.Name)
		}
	}
	return web.Fail(errNotFound)
}

// showFile answers GET _files/{resource}/{key}/{field}[?index=]: a file of a record the user may view.
func (p *Panel[U]) showFile(r *web.Request) *web.Response {
	res := p.findResource(r.PathValue("resource"))
	if res == nil || res.meta().form == nil {
		return web.Fail(errNotFound)
	}
	slug := res.meta().slug
	field := uploadField(res.meta().form.fields, r.PathValue("field"))
	if field == nil {
		return web.Fail(errNotFound)
	}
	var query struct {
		Index int `json:"index"`
	}
	if err := r.QueryInto(&query); err != nil {
		return web.Fail(err)
	}
	paths, err := res.storedFiles(r, auth.User[U](r), r.PathValue("key"), field)
	if err != nil {
		return web.Fail(err)
	}
	if query.Index < 0 || query.Index >= len(paths) || !ownedPath(field, slug, paths[query.Index]) {
		return web.Fail(errNotFound)
	}
	path := paths[query.Index]
	return serveFile(r, diskOf(r, field), path, mimeOf(path), path[strings.LastIndexByte(path, '/')+1:])
}

// serveFile sends a file with the headers of §7: inline only for raster images, downloaded otherwise.
func serveFile(r *web.Request, disk *storage.Disk, path, mime, name string) *web.Response {
	file, err := disk.ReadStream(r, path)
	if errors.Is(err, fs.ErrNotExist) || errors.Is(err, fs.ErrInvalid) {
		return web.Fail(errNotFound)
	}
	if err != nil {
		return web.Fail(err)
	}
	send := func(w io.Writer) error {
		defer file.Close()
		_, err := io.Copy(w, file)
		return err
	}
	var res *web.Response
	if shownInline(mime) {
		ascii := []rune(name)
		for i, c := range ascii {
			if c != ' ' && (c <= ' ' || c >= 0x7f || c == '"' || c == '\\') {
				ascii[i] = '_'
			}
		}
		res = web.Stream(send)
		res.Header.Set("Content-Disposition", fmt.Sprintf(`inline; filename="%s"`, string(ascii)))
	} else {
		// attachment; filename="<ascii>"; filename*=UTF-8''<encoded>
		res = web.StreamDownload(name, send)
	}
	res.Header.Set("Content-Type", mime)
	res.Header.Set("Content-Security-Policy", fileContentSecurityPolicy)
	res.Header.Set("X-Content-Type-Options", "nosniff")
	if info, err := file.Stat(); err == nil {
		res.Header.Set("Content-Length", strconv.FormatInt(info.Size(), 10))
	}
	return res
}

// diskFile is a file on a disk; fileCopy, a staged file and the path it is copied to.
type diskFile struct {
	disk *storage.Disk
	path string
}

type fileCopy struct {
	disk     *storage.Disk
	id, path string
}

// fileChanges is what saving a record does with files: copy staged files to their folder before the
// write, then remove the staged copies and the files the record no longer holds once the write is kept,
// or the new copies if it is not.
type fileChanges struct {
	copies  []fileCopy
	removed []diskFile
}

// prepareFiles turns the file values of the body into the paths the record will hold: each "upload:{id}"
// the user staged for this field becomes a new path, a path held already holds stays, anything else is
// 422. The request's input is rewritten, so the app's input type sees paths.
func (c *compiledResource[M, U]) prepareFiles(r *web.Request, p *Panel[U], user *U, record *M) (*fileChanges, error) {
	changes := &fileChanges{}
	if c.m.form == nil || !slices.ContainsFunc(c.m.form.fields, func(f compiledField) bool { return f.upload != nil }) {
		return changes, nil
	}
	body, err := r.JSON[map[string]jsontext.Value]()
	if err != nil {
		return nil, err
	}
	locale, userID, slug := p.locale, (*user).AuthIdentifier(), c.m.slug
	replace := map[string]any{}
	for i := range c.m.form.fields {
		f := &c.m.form.fields[i]
		raw, present := body[f.name]
		if f.upload == nil || !present {
			continue
		}
		refused := fieldError(f.name, textFileRefused.in(locale))
		node := f.node.(schema.FileUploadField)
		var value any
		if err := json.Unmarshal(raw, &value); err != nil {
			return nil, refused
		}
		var items []any
		switch v := value.(type) {
		case nil:
		case []any:
			if !node.Multiple {
				return nil, refused
			}
			items = v
		case string:
			if node.Multiple {
				return nil, refused
			}
			items = []any{v}
		default:
			return nil, refused
		}
		most := 1
		if node.Multiple {
			most = cmp.Or(node.MaxFiles, 20)
		}
		if len(items) > most {
			return nil, fieldError(f.name, textTooManyFiles.in(locale, most))
		}
		disk := diskOf(r, f)
		var held []string
		if record != nil {
			held = c.filePaths(record, f)
		}
		kept := make([]string, 0, len(items))
		for _, item := range items {
			text, ok := item.(string)
			if !ok {
				return nil, refused
			}
			if id, staged := strings.CutPrefix(text, "upload:"); staged {
				note, ok := p.stagedNote(r, disk, id, userID)
				ext := fileExtension(note.MIME)
				if !ok || ext == "" || !slices.Contains(node.Accept, note.MIME) || note.Resource != slug || note.Field != f.name {
					return nil, refused
				}
				path := fileDirectory(f, slug) + "/" + str.Random(storedNameLength) + "." + ext
				changes.copies = append(changes.copies, fileCopy{disk, id, path})
				kept = append(kept, path)
			} else if slices.Contains(held, text) && !slices.Contains(kept, text) {
				kept = append(kept, text)
			} else {
				return nil, refused
			}
		}
		for _, path := range held {
			if !slices.Contains(kept, path) && ownedPath(f, slug, path) {
				changes.removed = append(changes.removed, diskFile{disk, path})
			}
		}
		// Input values are rewritten one by one: a list's items are name.0, name.1, ...
		if node.Multiple {
			for i, path := range kept {
				replace[f.name+"."+strconv.Itoa(i)] = path
			}
		} else if len(kept) == 1 {
			replace[f.name] = kept[0]
		}
	}
	if len(replace) > 0 {
		r.Transform(func(key string, value any) any {
			if path, ok := replace[key]; ok {
				return path
			}
			return value
		})
	}
	return changes, nil
}

// copy copies the staged files to their folder, before the record is written.
func (fc *fileChanges) copy(ctx context.Context) error {
	for _, cp := range fc.copies {
		if err := cp.disk.Copy(ctx, stagedPath(cp.id), cp.path); err != nil {
			return err
		}
	}
	return nil
}

// finish runs after the write: when it was kept the staged copies and the files the record no longer
// holds go; when it was not, the new copies go. A file that cannot be removed is logged, not fatal.
func (fc *fileChanges) finish(ctx context.Context, kept bool) {
	var gone []diskFile
	for _, cp := range fc.copies {
		if kept {
			gone = append(gone, diskFile{cp.disk, stagedPath(cp.id)}, diskFile{cp.disk, notePath(cp.id)})
		} else {
			gone = append(gone, diskFile{cp.disk, cp.path})
		}
	}
	if kept {
		gone = append(gone, fc.removed...)
	}
	removeFiles(ctx, gone)
}

// ownedFiles are the files Tinoleaf kept for record, removed when the record is deleted for good.
func (c *compiledResource[M, U]) ownedFiles(ctx context.Context, record *M) []diskFile {
	if c.m.form == nil {
		return nil
	}
	var files []diskFile
	for i := range c.m.form.fields {
		f := &c.m.form.fields[i]
		if f.upload == nil {
			continue
		}
		for _, path := range c.filePaths(record, f) {
			if ownedPath(f, c.m.slug, path) {
				files = append(files, diskFile{diskOf(ctx, f), path})
			}
		}
	}
	return files
}

func removeFiles(ctx context.Context, files []diskFile) {
	for _, f := range files {
		if err := f.disk.Delete(ctx, f.path); err != nil && !errors.Is(err, fs.ErrNotExist) {
			slog.Warn("tinoleaf: could not remove a file", "path", f.path, "error", err)
		}
	}
}
