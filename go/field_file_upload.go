package tinoleaf

import (
	"fmt"
	"slices"
	"strings"

	"github.com/tinovn/tinoleaf/go/schema"
)

// uploadSpec is where a file field keeps its files.
type uploadSpec struct {
	disk string
	// directory is the declared folder, "" for tinoleaf/{resource}/{field}.
	directory    string
	hasDirectory bool
}

// FileUpload uploads files to a private disk through the panel: NewFileUpload(&p.ImagePath).Image().
// The model field holds the stored path (a string) or paths (a list); the type of each file is read from
// its first bytes, never from its name, and SVG, HTML or scripts are never accepted.
type FileUpload struct {
	fieldBase
	spec                  uploadSpec
	image, multiple       bool
	maxFiles, maxKB       int
	hasMaxFiles, hasMaxKB bool
	accept                []string
	noConstraintsHint     bool
}

// NewFileUpload returns a file field for a string, *string or string list model field pointer. It keeps
// files on the `local` disk under tinoleaf/{resource}/{field} unless Disk or Directory says otherwise.
// It panics when field is nil.
func NewFileUpload[T FileValue](field *T) *FileUpload {
	f := &FileUpload{fieldBase: newFieldBase(field), spec: uploadSpec{disk: "local"}}
	f.def.upload = &f.spec
	f.def.validate = f.check
	f.def.build = func(n nodeName) schema.Field {
		return schema.FileUploadField{
			Name:              n.Name,
			Label:             f.resolvedLabel(n.Label),
			Required:          f.def.required,
			Disabled:          f.disabled,
			DisabledWhen:      n.DisabledWhen,
			VisibleWhen:       n.VisibleWhen,
			Hint:              f.hint,
			Placeholder:       f.placeholder,
			Span:              f.span,
			Image:             f.image,
			Multiple:          f.multiple,
			MaxFiles:          f.maxFiles,
			MaxKB:             f.kb(),
			Accept:            f.types(),
			NoConstraintsHint: f.noConstraintsHint,
		}
	}
	return f
}

func (f *FileUpload) kb() int {
	if f.hasMaxKB {
		return f.maxKB
	}
	return defaultMaxKB
}

// types are the accepted types: the declared ones, else the four raster images for an image field.
func (f *FileUpload) types() []string {
	if len(f.accept) == 0 && f.image {
		return slices.Clone(rasterImages)
	}
	return slices.Clone(f.accept)
}

// check stops the panel at boot when the field could take a file that runs script or leave its folder.
func (f *FileUpload) check(name string) error {
	if kb := f.kb(); kb < 1 || kb > maxKB {
		return fmt.Errorf("field `%s` MaxKB(%d) must be 1 to %d.", name, kb, maxKB)
	}
	if f.hasMaxFiles {
		if !f.multiple {
			return fmt.Errorf("field `%s` has MaxFiles without Multiple(); add `.Multiple()`.", name)
		}
		if f.maxFiles < 1 || f.maxFiles > 20 {
			return fmt.Errorf("field `%s` MaxFiles(%d) must be 1 to 20.", name, f.maxFiles)
		}
	}
	types := f.types()
	if len(types) == 0 {
		return fmt.Errorf("field `%s` accepts no type; add `.Image()` or `.AcceptedTypes(..)`.", name)
	}
	for _, mime := range types {
		if why := refusedType(mime); why != "" {
			return fmt.Errorf("field `%s` AcceptedTypes: %s.", name, why)
		}
		if f.image && !slices.Contains(rasterImages, mime) {
			return fmt.Errorf("field `%s` is Image() but accepts `%s`; an image field takes only %s.", name, mime, strings.Join(rasterImages, ", "))
		}
	}
	if f.spec.hasDirectory && !validDirectory(f.spec.directory) {
		return fmt.Errorf("field `%s` Directory(%q) must be lowercase letters, digits, `-`, `_` and single `/`, such as `products/covers`.", name, f.spec.directory)
	}
	if f.spec.disk == "" {
		return fmt.Errorf("field `%s` Disk(\"\") needs the name of a disk.", name)
	}
	return nil
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *FileUpload) Label(label string) *FileUpload {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *FileUpload) Required() *FileUpload {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *FileUpload) Disabled() *FileUpload {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// Not supported on FileUpload yet; rejected at boot.
func (f *FileUpload) DisabledWhen(cond Condition) *FileUpload {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *FileUpload) VisibleWhen(cond Condition) *FileUpload {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *FileUpload) Hint(hint string) *FileUpload {
	f.setHint(hint)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *FileUpload) ColumnSpanFull() *FileUpload {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *FileUpload) ColumnSpan(n int) *FileUpload {
	f.setColumnSpan(n)
	return f
}

// Image takes only JPEG, PNG, WebP or GIF images of at most 8192 × 8192 pixels, shown as thumbnails.
func (f *FileUpload) Image() *FileUpload {
	f.image = true
	return f
}

// Multiple takes a list of files; the model field must be a string list.
func (f *FileUpload) Multiple() *FileUpload {
	f.multiple = true
	return f
}

// MaxFiles caps the number of files of a Multiple field (1..20). Default: 20.
func (f *FileUpload) MaxFiles(n int) *FileUpload {
	f.maxFiles, f.hasMaxFiles = n, true
	return f
}

// MaxKB caps the size of each file, in KB (1..20480). Default: 5120.
func (f *FileUpload) MaxKB(kb int) *FileUpload {
	f.maxKB, f.hasMaxKB = kb, true
	return f
}

// AcceptedTypes lists the types the field takes, such as "application/pdf": types read from a file's
// first bytes only (JPEG, PNG, WebP, GIF, PDF, ZIP, DOCX, XLSX, PPTX). Default for Image(): the four images.
func (f *FileUpload) AcceptedTypes(types ...string) *FileUpload {
	f.accept = append(f.accept, types...)
	return f
}

// Disk names the filesystem disk that keeps the files. Default: "local", which is not served publicly;
// the panel sends each file itself, to users who may view its record.
func (f *FileUpload) Disk(name string) *FileUpload {
	f.spec.disk = name
	return f
}

// Directory sets the folder of the files on the disk, such as "products/covers". Default:
// tinoleaf/{resource}/{field}.
func (f *FileUpload) Directory(directory string) *FileUpload {
	f.spec.directory, f.spec.hasDirectory = directory, true
	return f
}

// ConstraintsHint shows or hides the automatic file-count, format, and size summary below the dropzone. Default: true.
func (f *FileUpload) ConstraintsHint(enabled bool) *FileUpload {
	f.noConstraintsHint = !enabled
	return f
}
