// Package modelparse reads Laravel Go model structs from Go source files using go/parser and go/ast,
// and maps their fields to Tinoleaf form inputs and table columns for make:tinoleaf-resource --generate.
package modelparse

import (
	"bytes"
	"fmt"
	"go/ast"
	"go/parser"
	"go/printer"
	"go/token"
	"os"
	"path"
	"path/filepath"
	"reflect"
	"slices"
	"strconv"
	"strings"

	"go.laravel.com/str"
)

// Kind is what a field holds, for the mapping.
type Kind int

const (
	KindOther Kind = iota
	KindString
	KindBool
	KindInt
	KindUint
	KindFloat
	KindTime // time.Time
	KindDate // date.Date of go.laravel.com/date
)

// Field describes one field of a model struct read from Go source.
type Field struct {
	Name     string // Go field name, e.g. "CategoryID"
	Column   string // database column ("" when not a column: relationship, db:"-", unexported, embedded)
	JSON     string // json name from the tag ("" when no tag; "-" when json:"-")
	Type     string // the type as written in source, e.g. "*int64", "time.Time", "date.Date", "OrderStatus"
	Kind     Kind   // after removing one pointer
	Pointer  bool   // the type is *T (nullable column)
	Default  bool   // db:",default"
	Key      bool   // the model key
	Relation string // "belongs_to", "has_many", … when tagged model:"…"; Column is "" then
	Target   string // for a relationship: the target type name without package or pointer/slice ("Category")
	Doc      string // the field's doc comment, trimmed
}

type relationOptions struct {
	foreignKey string
	ownerKey   string
}

// Model describes a model struct and the methods declared on it in its package directory.
type Model struct {
	Name    string   // "Product"
	Table   string   // plural snake_case of Name, or the string literal returned by TableName() string
	Fields  []Field  // in source order, every field (exported or not; embedded fields listed with Name = type name, Column "")
	Methods []string // names of methods declared on Model or *Model in the same package directory (for TableName, Rules, …)

	relationOpts map[string]relationOptions
}

// Parse reads the struct type named typeName from the Go files of dir (not _test.go files). It returns an
// error naming the directory when the type is not found or is not a struct.
func Parse(dir, typeName string) (*Model, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("modelparse: read %s: %w", dir, err)
	}

	fset := token.NewFileSet()
	var files []*ast.File
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		if !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		filePath := filepath.Join(dir, name)
		file, err := parser.ParseFile(fset, filePath, nil, parser.ParseComments)
		if err != nil {
			return nil, fmt.Errorf("modelparse: parse %s: %w", filePath, err)
		}
		files = append(files, file)
	}

	var modelStruct *ast.StructType
	var modelFile *ast.File
	for _, file := range files {
		for _, decl := range file.Decls {
			gen, ok := decl.(*ast.GenDecl)
			if !ok || gen.Tok != token.TYPE {
				continue
			}
			for _, spec := range gen.Specs {
				ts, ok := spec.(*ast.TypeSpec)
				if !ok || ts.Name.Name != typeName {
					continue
				}
				st, ok := ts.Type.(*ast.StructType)
				if !ok {
					return nil, fmt.Errorf("modelparse: type %s in %s is not a struct", typeName, dir)
				}
				modelStruct = st
				modelFile = file
				break
			}
			if modelStruct != nil {
				break
			}
		}
		if modelStruct != nil {
			break
		}
	}
	if modelStruct == nil {
		return nil, fmt.Errorf("modelparse: struct %s not found in %s", typeName, dir)
	}

	m := &Model{
		Name:  typeName,
		Table: str.Plural(str.Snake(typeName)),
	}

	imports := fileImports(modelFile)
	if modelStruct.Fields != nil {
		for _, af := range modelStruct.Fields.List {
			m.appendFields(fset, af, imports)
		}
	}

	pkgName := modelFile.Name.Name
	for _, file := range files {
		if file.Name.Name != pkgName {
			continue
		}
		for _, decl := range file.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok || fn.Recv == nil || len(fn.Recv.List) != 1 {
				continue
			}
			if recvTypeName(fn.Recv.List[0].Type) != typeName {
				continue
			}
			m.Methods = append(m.Methods, fn.Name.Name)
			if fn.Name.Name == "TableName" {
				if table, ok := tableNameLiteral(fn); ok && table != "" {
					m.Table = table
				}
			}
		}
	}

	return m, nil
}

// ForeignKey returns the field holding the key of the belongs_to relationship rel (rel.Relation == "belongs_to"):
// the column named by the model tag's foreign_key option when present, else the column str.Snake(rel.Name)+"_id"
// or the field named rel.Name+"ID". ok is false when there is none.
func (m *Model) ForeignKey(rel Field) (Field, bool) {
	if m == nil || rel.Relation != "belongs_to" {
		return Field{}, false
	}
	if opts, ok := m.relationOpts[rel.Name]; ok && opts.foreignKey != "" {
		for _, f := range m.Fields {
			if f.Column != "" && f.Column == opts.foreignKey {
				return f, true
			}
		}
		return Field{}, false
	}
	wantCol := str.Snake(rel.Name) + "_id"
	for _, f := range m.Fields {
		if f.Column != "" && f.Column == wantCol {
			return f, true
		}
	}
	wantName := rel.Name + "ID"
	for _, f := range m.Fields {
		if f.Column != "" && f.Name == wantName {
			return f, true
		}
	}
	return Field{}, false
}

func (m *Model) hasOwnerKey(relName string) bool {
	if m == nil {
		return false
	}
	return m.relationOpts[relName].ownerKey != ""
}

func (m *Model) appendFields(fset *token.FileSet, af *ast.Field, imports map[string]string) {
	tag := parseStructTag(af.Tag)
	typeStr := exprString(fset, af.Type)
	kind, isPtr := fieldKind(af.Type, imports)
	doc := strings.TrimSpace(af.Doc.Text())
	jsonName := parseJSONName(tag)
	dbName, hasDefault := parseDBTag(tag)
	hasModelTag, relKind, relOpts := parseModelTag(tag)

	if len(af.Names) == 0 {
		m.Fields = append(m.Fields, Field{
			Name:    baseTypeName(af.Type),
			JSON:    jsonName,
			Type:    typeStr,
			Kind:    kind,
			Pointer: isPtr,
			Doc:     doc,
		})
		return
	}

	for _, ident := range af.Names {
		name := ident.Name
		var col string
		var isDefault, isKey bool
		if ast.IsExported(name) && dbName != "-" && !hasModelTag {
			col = dbName
			if col == "" {
				col = str.Snake(name)
			}
			isDefault = hasDefault
			// go.laravel.com/model.KeyField always identifies the model key by the ID field name
			// (with an optional custom db:"..." column name); there is no model:"key" tag.
			isKey = name == "ID"
		}

		var target string
		if relKind != "" {
			target = baseTypeName(af.Type)
			if relOpts.foreignKey != "" || relOpts.ownerKey != "" {
				if m.relationOpts == nil {
					m.relationOpts = make(map[string]relationOptions)
				}
				m.relationOpts[name] = relOpts
			}
		}

		m.Fields = append(m.Fields, Field{
			Name:     name,
			Column:   col,
			JSON:     jsonName,
			Type:     typeStr,
			Kind:     kind,
			Pointer:  isPtr,
			Default:  isDefault,
			Key:      isKey,
			Relation: relKind,
			Target:   target,
			Doc:      doc,
		})
	}
}

func fileImports(file *ast.File) map[string]string {
	imports := make(map[string]string, len(file.Imports))
	for _, imp := range file.Imports {
		importPath, err := strconv.Unquote(imp.Path.Value)
		if err != nil {
			continue
		}
		var local string
		if imp.Name != nil {
			if imp.Name.Name == "_" || imp.Name.Name == "." {
				continue
			}
			local = imp.Name.Name
		} else {
			local = path.Base(importPath)
		}
		imports[local] = importPath
	}
	return imports
}

func parseStructTag(lit *ast.BasicLit) reflect.StructTag {
	if lit == nil {
		return ""
	}
	raw, err := strconv.Unquote(lit.Value)
	if err != nil {
		return ""
	}
	return reflect.StructTag(raw)
}

func parseJSONName(tag reflect.StructTag) string {
	val, ok := tag.Lookup("json")
	if !ok {
		return ""
	}
	if val == "-" {
		return "-"
	}
	name, _, _ := strings.Cut(val, ",")
	return name
}

func parseDBTag(tag reflect.StructTag) (col string, hasDefault bool) {
	val, ok := tag.Lookup("db")
	if !ok {
		return "", false
	}
	col, rawOpts, hasComma := strings.Cut(val, ",")
	if hasComma {
		hasDefault = slices.Contains(strings.Split(rawOpts, ","), "default")
	}
	return col, hasDefault
}

func parseModelTag(tag reflect.StructTag) (hasTag bool, relation string, opts relationOptions) {
	val, ok := tag.Lookup("model")
	if !ok {
		return false, "", relationOptions{}
	}
	kind, rawOpts, _ := strings.Cut(val, ",")
	if kind == "" || kind == "join" || kind == "count" || isAggregateTag(kind) {
		return true, "", relationOptions{}
	}
	for opt := range strings.SplitSeq(rawOpts, ",") {
		if opt == "" {
			continue
		}
		key, value, ok := strings.Cut(opt, "=")
		if !ok || value == "" {
			continue
		}
		switch key {
		case "foreign_key":
			opts.foreignKey = value
		case "owner_key":
			opts.ownerKey = value
		}
	}
	return true, kind, opts
}

func isAggregateTag(kind string) bool {
	fn, _, ok := strings.Cut(kind, "=")
	if !ok {
		return false
	}
	switch fn {
	case "sum", "avg", "min", "max", "exists":
		return true
	}
	return false
}

func exprString(fset *token.FileSet, expr ast.Expr) string {
	var buf bytes.Buffer
	if err := printer.Fprint(&buf, fset, expr); err != nil {
		return ""
	}
	return buf.String()
}

func fieldKind(expr ast.Expr, imports map[string]string) (Kind, bool) {
	expr = ast.Unparen(expr)
	isPtr := false
	if star, ok := expr.(*ast.StarExpr); ok {
		isPtr = true
		expr = ast.Unparen(star.X)
	}
	switch t := expr.(type) {
	case *ast.Ident:
		switch t.Name {
		case "string":
			return KindString, isPtr
		case "bool":
			return KindBool, isPtr
		case "int", "int8", "int16", "int32", "int64":
			return KindInt, isPtr
		case "uint", "uint8", "uint16", "uint32", "uint64":
			return KindUint, isPtr
		case "float32", "float64":
			return KindFloat, isPtr
		}
	case *ast.SelectorExpr:
		pkg, ok := t.X.(*ast.Ident)
		if !ok {
			return KindOther, isPtr
		}
		if importPath, imported := imports[pkg.Name]; imported {
			switch {
			case importPath == "time" && t.Sel.Name == "Time":
				return KindTime, isPtr
			case importPath == "go.laravel.com/date" && t.Sel.Name == "Date":
				return KindDate, isPtr
			}
			return KindOther, isPtr
		}
		switch {
		case pkg.Name == "time" && t.Sel.Name == "Time":
			return KindTime, isPtr
		case pkg.Name == "date" && t.Sel.Name == "Date":
			return KindDate, isPtr
		}
	}
	return KindOther, isPtr
}

func baseTypeName(expr ast.Expr) string {
	for {
		switch t := expr.(type) {
		case *ast.ParenExpr:
			expr = t.X
		case *ast.StarExpr:
			expr = t.X
		case *ast.ArrayType:
			expr = t.Elt
		case *ast.IndexExpr:
			expr = t.X
		case *ast.IndexListExpr:
			expr = t.X
		case *ast.SelectorExpr:
			return t.Sel.Name
		case *ast.Ident:
			return t.Name
		default:
			return ""
		}
	}
}

func recvTypeName(expr ast.Expr) string {
	for {
		switch t := expr.(type) {
		case *ast.ParenExpr:
			expr = t.X
		case *ast.StarExpr:
			expr = t.X
		case *ast.IndexExpr:
			expr = t.X
		case *ast.IndexListExpr:
			expr = t.X
		case *ast.Ident:
			return t.Name
		default:
			return ""
		}
	}
}

func tableNameLiteral(fn *ast.FuncDecl) (string, bool) {
	if fn.Type.Params != nil && len(fn.Type.Params.List) > 0 {
		return "", false
	}
	if fn.Type.Results == nil || len(fn.Type.Results.List) != 1 {
		return "", false
	}
	res := fn.Type.Results.List[0]
	if len(res.Names) > 1 {
		return "", false
	}
	ident, ok := res.Type.(*ast.Ident)
	if !ok || ident.Name != "string" {
		return "", false
	}
	if fn.Body == nil || len(fn.Body.List) != 1 {
		return "", false
	}
	ret, ok := fn.Body.List[0].(*ast.ReturnStmt)
	if !ok || len(ret.Results) != 1 {
		return "", false
	}
	lit, ok := ast.Unparen(ret.Results[0]).(*ast.BasicLit)
	if !ok || lit.Kind != token.STRING {
		return "", false
	}
	val, err := strconv.Unquote(lit.Value)
	if err != nil {
		return "", false
	}
	return val, true
}
