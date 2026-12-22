package tinoleaf

import (
	"context"
	"fmt"
	"reflect"

	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/schema"
)

const (
	// DefaultCSVExportMaxRows is the default row cap for CSV exports when MaxRows is omitted.
	DefaultCSVExportMaxRows = 10_000
	// DefaultCSVImportMaxRows is the default row cap for CSV imports when MaxRows is omitted.
	DefaultCSVImportMaxRows = 1_000
	// DefaultCSVImportMaxKB is the default upload size cap in kilobytes (2 MiB) when MaxKB is omitted.
	DefaultCSVImportMaxKB = 2_048
	// MaxCSVRows is the hard upper bound for max_rows on CSV export and import (schema v1.4).
	MaxCSVRows = 50_000
	// MaxCSVImportKB is the hard upper bound for max_kb on CSV import (10 MiB, schema v1.4).
	MaxCSVImportKB = 10_240
)

// CSVExportDef is a CSV export configuration accepted by Table.ExportCSV: *CSVExport[U].
type CSVExportDef interface {
	csvExportDef() *csvExportDef
}

// CSVImportDef is a CSV import configuration accepted by Table.ImportCSV: *CSVImport[M, U].
type CSVImportDef interface {
	csvImportDef() *csvImportDef
}

// CSVExport configures CSV export on a resource table (Table.ExportCSV).
// By default it exports the columns declared on the Table. CanExport is required and checked at boot.
type CSVExport[U auth.Authenticatable] struct {
	filename          string
	filenameSet       bool
	maxRows           int
	canExport         auth.Ability[U]
	canExportUnmasked auth.Ability[U]
}

// NewCSVExport returns a CSV export builder with default MaxRows (10000) and no custom filename.
func NewCSVExport[U auth.Authenticatable]() *CSVExport[U] {
	return &CSVExport[U]{maxRows: DefaultCSVExportMaxRows}
}

// Filename sets the download filename suggested in Content-Disposition, such as "don-hang.csv".
func (e *CSVExport[U]) Filename(name string) *CSVExport[U] {
	e.filename = name
	e.filenameSet = true
	return e
}

// MaxRows sets the maximum rows exported in one download (1..=50000). Default 10000.
func (e *CSVExport[U]) MaxRows(n int) *CSVExport[U] {
	e.maxRows = n
	return e
}

// CanExport sets the policy deciding whether a user may export rows from this table.
// Required: omitting it stops startup during Panel.Register.
func (e *CSVExport[U]) CanExport(ability auth.Ability[U]) *CSVExport[U] {
	e.canExport = ability
	return e
}

// CanExportUnmasked sets the optional policy deciding whether a user may export unmasked values
// (GET /_export/{resource}?unmasked=1) when the table declares masked columns. Denies by default when omitted.
func (e *CSVExport[U]) CanExportUnmasked(ability auth.Ability[U]) *CSVExport[U] {
	e.canExportUnmasked = ability
	return e
}

// ToSpec builds the static schema v1 CSVExportSpec.
// The server emits it on Table.CSVExport only when CanExport allows the current user.
func (e *CSVExport[U]) ToSpec() schema.CSVExportSpec {
	return schema.CSVExportSpec{
		Filename: e.filename,
		MaxRows:  e.maxRows,
	}
}

func (e *CSVExport[U]) csvExportDef() *csvExportDef {
	if e == nil {
		return nil
	}
	return &csvExportDef{
		spec:         e.ToSpec(),
		filenameSet:  e.filenameSet,
		userType:     reflect.TypeFor[U](),
		hasCanExport: e.canExport != nil,
		canExport: func(ctx context.Context, user any) (bool, error) {
			if e.canExport == nil {
				return false, nil
			}
			u, ok := user.(*U)
			if !ok {
				return false, nil
			}
			return allowed(ctx, u, e.canExport)
		},
		canExportUnmasked: func(ctx context.Context, user any) (bool, error) {
			if e.canExportUnmasked == nil {
				return false, nil
			}
			u, ok := user.(*U)
			if !ok {
				return false, nil
			}
			return allowed(ctx, u, e.canExportUnmasked)
		},
	}
}

// CSVImport configures CSV import on a resource table (Table.ImportCSV).
// CanImport is required and checked at boot together with row/size caps, create-form field membership,
// and sensitive-field blocking.
type CSVImport[M any, U auth.Authenticatable] struct {
	maxRows   int
	maxKB     int
	columns   []schema.CSVImportColumn
	canImport auth.Ability[U]
}

// NewCSVImport returns a CSV import builder with default MaxRows (1000) and MaxKB (2048).
func NewCSVImport[M any, U auth.Authenticatable]() *CSVImport[M, U] {
	return &CSVImport[M, U]{
		maxRows: DefaultCSVImportMaxRows,
		maxKB:   DefaultCSVImportMaxKB,
	}
}

// MaxRows sets the maximum data rows accepted in one upload (1..=50000). Default 1000.
func (i *CSVImport[M, U]) MaxRows(n int) *CSVImport[M, U] {
	i.maxRows = n
	return i
}

// MaxKB sets the maximum upload size in kilobytes (1..=10240). Default 2048.
func (i *CSVImport[M, U]) MaxKB(kb int) *CSVImport[M, U] {
	i.maxKB = kb
	return i
}

// CanImport sets the policy deciding whether a user may download the template and import rows.
// Required: omitting it stops startup during Panel.Register.
func (i *CSVImport[M, U]) CanImport(ability auth.Ability[U]) *CSVImport[M, U] {
	i.canImport = ability
	return i
}

// Column declares one accepted CSV column mapped to create-form field name and shown as label in the template.
func (i *CSVImport[M, U]) Column(name, label string, required bool) *CSVImport[M, U] {
	i.columns = append(i.columns, schema.CSVImportColumn{
		Name:     name,
		Label:    label,
		Required: required,
	})
	return i
}

// ToSpec builds the static schema v1 CSVImportSpec.
// The server emits it on Table.CSVImport only when both CanImport and CanCreate allow the current user.
func (i *CSVImport[M, U]) ToSpec() schema.CSVImportSpec {
	cols := make([]schema.CSVImportColumn, len(i.columns))
	copy(cols, i.columns)
	return schema.CSVImportSpec{
		MaxRows: i.maxRows,
		MaxKB:   i.maxKB,
		Columns: cols,
	}
}

func (i *CSVImport[M, U]) csvImportDef() *csvImportDef {
	if i == nil {
		return nil
	}
	return &csvImportDef{
		spec:         i.ToSpec(),
		modelType:    reflect.TypeFor[M](),
		userType:     reflect.TypeFor[U](),
		hasCanImport: i.canImport != nil,
		canImport: func(ctx context.Context, user any) (bool, error) {
			if i.canImport == nil {
				return false, nil
			}
			u, ok := user.(*U)
			if !ok {
				return false, nil
			}
			return allowed(ctx, u, i.canImport)
		},
	}
}

type csvExportDef struct {
	spec              schema.CSVExportSpec
	filenameSet       bool
	userType          reflect.Type
	hasCanExport      bool
	canExport         func(ctx context.Context, user any) (bool, error)
	canExportUnmasked func(ctx context.Context, user any) (bool, error)
}

type csvImportDef struct {
	spec         schema.CSVImportSpec
	modelType    reflect.Type
	userType     reflect.Type
	hasCanImport bool
	canImport    func(ctx context.Context, user any) (bool, error)
}

type compiledCSVExport struct {
	spec              schema.CSVExportSpec
	filenameSet       bool
	userType          reflect.Type
	hasCanExport      bool
	canExport         func(ctx context.Context, user any) (bool, error)
	canExportUnmasked func(ctx context.Context, user any) (bool, error)
}

type compiledCSVImport struct {
	spec         schema.CSVImportSpec
	modelType    reflect.Type
	userType     reflect.Type
	hasCanImport bool
	canImport    func(ctx context.Context, user any) (bool, error)
}

func compileCSVExport(e CSVExportDef, r resolver) (*compiledCSVExport, error) {
	if e == nil {
		return nil, nil
	}
	def := e.csvExportDef()
	if def == nil {
		return nil, fmt.Errorf("%s: nil CSV export configuration", r.where)
	}
	return &compiledCSVExport{
		spec:              def.spec,
		filenameSet:       def.filenameSet,
		userType:          def.userType,
		hasCanExport:      def.hasCanExport,
		canExport:         def.canExport,
		canExportUnmasked: def.canExportUnmasked,
	}, nil
}

func compileCSVImport(i CSVImportDef, r resolver) (*compiledCSVImport, error) {
	if i == nil {
		return nil, nil
	}
	def := i.csvImportDef()
	if def == nil {
		return nil, fmt.Errorf("%s: nil CSV import configuration", r.where)
	}
	return &compiledCSVImport{
		spec:         def.spec,
		modelType:    def.modelType,
		userType:     def.userType,
		hasCanImport: def.hasCanImport,
		canImport:    def.canImport,
	}, nil
}
