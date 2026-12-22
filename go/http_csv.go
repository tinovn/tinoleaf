package tinoleaf

import (
	"bytes"
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"reflect"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// _export and _import (schema/v1/http-contract.md §4): the rows a user sees as CSV, and CSV rows in through
// the create form's input. Permissions come before anything else is read: CanViewAny and CanExport before
// the query, CanCreate and CanImport before the file (403 beats 413 and 422). An export goes through the
// _rows pipeline of Query(user), writes only the declared columns and makes every formula-like text cell
// inert. An import checks each row like a create request (the create input, checkRelations, inScope) in
// one transaction: one bad row and nothing is kept.
const (
	csvContentType = "text/csv; charset=utf-8"
	// csvExportBatch is the records read from the database at a time while exporting.
	csvExportBatch = 500
	// csvMaxRowErrors is the row errors listed in a failed import's answer.
	csvMaxRowErrors = 50
	// csvMaxIDs is the keys ids[] may name.
	csvMaxIDs = 100
	// csvRowKey is the error key of a row that fails as a whole rather than on one column.
	csvRowKey = "_row"
)

// csvBOM is the UTF-8 byte order mark: Excel on Windows reads a file without it in the system code page.
var csvBOM = []byte{0xEF, 0xBB, 0xBF}

// csvLimit counts exports and imports of one user: each reads or writes up to thousands of rows.
var csvLimit = rate.Per(10, time.Minute)

func (p *Panel[U]) csvAttempt(r *web.Request, user *U) error {
	_, err := rate.Attempt(r, fmt.Sprintf("tinoleaf:%s:csv:%s", p.id, (*user).AuthIdentifier()), csvLimit)
	return err
}

func (p *Panel[U]) exportCSV(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response { return res.exportCSV(r, p, user) })
}

func (p *Panel[U]) importTemplate(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response { return res.importTemplate(r, user) })
}

func (p *Panel[U]) importCSV(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response { return res.importCSV(r, p, user) })
}

func classifyUnmaskedQuery(query url.Values) (wantUnmasked bool, valid bool) {
	vals, exists := query["unmasked"]
	if !exists || len(vals) == 0 {
		return false, true
	}
	if len(vals) > 1 {
		return false, false
	}
	switch strings.TrimSpace(vals[0]) {
	case "", "0", "false":
		return false, true
	case "1", "true":
		return true, true
	default:
		return false, false
	}
}

// exportCSV answers GET _export/{resource}: the rows the list query matches (or the ids[] it selects), at
// most max_rows, as a CSV file of the table's declared columns.
func (c *compiledResource[M, U]) exportCSV(r *web.Request, p *Panel[U], user *U) *web.Response {
	export := c.m.table.csvExport
	if export == nil {
		return web.Fail(errNotFound)
	}
	if ok, err := c.canViewAny(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	if ok, err := export.canExport(r, user); err != nil || !ok {
		return web.Fail(forbiddenOr(err))
	}
	qParams := r.URL.Query()
	// Check both `unmasked` and array-style `unmasked[]` so 403 always beats 429 and 422 for unauthorized users.
	wantUnmasked, validUnmasked := classifyUnmaskedQuery(qParams)
	if _, hasArray := qParams["unmasked[]"]; hasArray {
		validUnmasked = false
	}
	if wantUnmasked || !validUnmasked {
		ok, err := false, error(nil)
		if export.canExportUnmasked != nil {
			ok, err = export.canExportUnmasked(r, user)
		}
		if err != nil || !ok {
			return web.Fail(forbiddenOr(err))
		}
	}
	if err := p.csvAttempt(r, user); err != nil {
		return web.Fail(err)
	}
	if !validUnmasked {
		return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "unmasked", Messages: []string{invalidUnmaskedMessage(p.locale)}}}})
	}
	var narrow func(*model.Builder[M]) *model.Builder[M]
	if ids, ok := r.URL.Query()["ids[]"]; ok {
		if len(ids) < 1 || len(ids) > csvMaxIDs {
			return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "ids", Messages: []string{textIdsCount.in(p.locale)}}}})
		}
		keys, err := c.visibleKeys(r, user, ids)
		if err != nil {
			return web.Fail(err)
		}
		column := c.m.model.Table + "." + c.m.model.Key.Name
		narrow = func(b *model.Builder[M]) *model.Builder[M] { return b.WhereIn(column, keys) }
	}
	builder, err := c.listQuery(r, p, user, c.m.table, narrow)
	if err != nil {
		return web.Fail(err)
	}
	columns := c.m.table.columns
	var out bytes.Buffer
	out.Write(csvBOM)
	header := make([]string, len(columns))
	for i, col := range columns {
		header[i] = csvDefuse(columnLabel(col.node))
	}
	writeCSVRecord(&out, header)
	for written := 0; written < export.spec.MaxRows; {
		take := min(csvExportBatch, export.spec.MaxRows-written)
		records, err := builder.Offset(written).Limit(take).Get(r)
		if err != nil {
			return web.Fail(err)
		}
		rows, err := c.projectWithMask(r, p, user, columns, records, !wantUnmasked)
		if err != nil {
			return web.Fail(err)
		}
		for _, row := range rows {
			cells := make([]string, len(columns))
			for i, col := range columns {
				cells[i] = csvCell(p.locale, col.node, row.Values[col.name])
			}
			writeCSVRecord(&out, cells)
		}
		written += len(records)
		if len(records) < take {
			break
		}
	}
	filename := export.spec.Filename
	if filename == "" {
		filename = c.m.slug + ".csv"
	}
	return csvDownload(filename, out.Bytes())
}

// visibleKeys parses the selected keys (each counted once); every one must name a record in Query(user),
// in the trash or not, else the whole export is 404.
func (c *compiledResource[M, U]) visibleKeys(ctx context.Context, user *U, ids []string) ([]any, error) {
	var keys []any
	seen := map[string]bool{}
	for _, raw := range ids {
		if seen[raw] {
			continue
		}
		seen[raw] = true
		key, ok := parseKey(c.m.model.Key.Type, raw)
		if !ok {
			return nil, errNotFound
		}
		keys = append(keys, key)
	}
	found, err := c.query(ctx, user, scopeAny).WhereIn(c.m.model.Table+"."+c.m.model.Key.Name, keys).Count(ctx)
	if err != nil {
		return nil, err
	}
	if found != len(keys) {
		return nil, errNotFound
	}
	return keys, nil
}

// importTemplate answers GET _import/{resource}/template: the header row of the columns an import takes.
func (c *compiledResource[M, U]) importTemplate(r *web.Request, user *U) *web.Response {
	imp := c.m.table.csvImport
	if imp == nil {
		return web.Fail(errNotFound)
	}
	if err := c.mayImport(r, user, imp); err != nil {
		return web.Fail(err)
	}
	var out bytes.Buffer
	out.Write(csvBOM)
	header := make([]string, len(imp.spec.Columns))
	for i, col := range imp.spec.Columns {
		header[i] = csvDefuse(col.Label)
	}
	writeCSVRecord(&out, header)
	return csvDownload(c.m.slug+"-mau.csv", out.Bytes())
}

// mayImport is nil when the user may both create records and import them.
func (c *compiledResource[M, U]) mayImport(ctx context.Context, user *U, imp *compiledCSVImport) error {
	if ok, err := c.canCreate(ctx, user); err != nil || !ok || c.def.Create == nil {
		return forbiddenOr(err)
	}
	if ok, err := imp.canImport(ctx, user); err != nil || !ok {
		return forbiddenOr(err)
	}
	return nil
}

// csvOffers is the CSV export (CanViewAny passed already, then CanExport) and import (mayImport) the list
// page offers user.
func (c *compiledResource[M, U]) csvOffers(ctx context.Context, user *U) (*schema.CSVExportSpec, *schema.CSVImportSpec, error) {
	var export *schema.CSVExportSpec
	var imp *schema.CSVImportSpec
	if e := c.m.table.csvExport; e != nil {
		ok, err := e.canExport(ctx, user)
		if err != nil {
			return nil, nil, err
		}
		if ok {
			spec := e.spec
			hasMasked := slices.ContainsFunc(c.m.table.columns, func(col compiledColumn) bool { return col.mask.enabled() })
			if hasMasked && e.canExportUnmasked != nil {
				unmaskedOK, err := e.canExportUnmasked(ctx, user)
				if err != nil {
					return nil, nil, err
				}
				spec.CanExportUnmasked = unmaskedOK
			}
			export = &spec
		}
	}
	if i := c.m.table.csvImport; i != nil {
		err := c.mayImport(ctx, user, i)
		if err != nil && !errors.Is(err, errForbidden) {
			return nil, nil, err
		}
		if err == nil {
			spec := i.spec
			imp = &spec
		}
	}
	return export, imp, nil
}

// csvRowsFailed carries a failed import's answer out of the transaction as its error, so that the rows
// are rolled back.
type csvRowsFailed struct{ body schema.CSVImportFailed }

func (e *csvRowsFailed) Error() string { return e.body.Message }

// importCSV answers POST _import/{resource}: one record for each data row of the uploaded file, each
// checked like a create request, all in one transaction.
func (c *compiledResource[M, U]) importCSV(r *web.Request, p *Panel[U], user *U) *web.Response {
	imp := c.m.table.csvImport
	if imp == nil {
		return web.Fail(errNotFound)
	}
	if err := c.mayImport(r, user, imp); err != nil {
		return web.Fail(err)
	}
	if err := p.csvAttempt(r, user); err != nil {
		return web.Fail(err)
	}
	locale := p.locale
	var upload struct {
		File *web.Upload `json:"file"`
	}
	if err := r.ValidateInto(&upload); err != nil {
		return web.Fail(err)
	}
	if upload.File == nil {
		return web.Fail(csvFileError(csvFileMissing.in(locale)))
	}
	if upload.File.Size > int64(imp.spec.MaxKB)*1024 {
		return web.Fail(&web.Error{Status: http.StatusRequestEntityTooLarge, Message: csvTooLarge.in(locale, imp.spec.MaxKB)})
	}
	file, err := upload.File.Open()
	if err != nil {
		return web.Fail(err)
	}
	contents, err := io.ReadAll(file)
	file.Close()
	if err != nil {
		return web.Fail(err)
	}
	rows, err := readCSVRows(locale, imp.spec, contents)
	if err != nil {
		return web.Fail(err)
	}
	labels := fieldLabelMap(c.m.form.fields)
	imported := 0
	err = db.Transaction(r, func(ctx context.Context) error {
		var rowErrors []schema.CSVImportRowError
		failed := 0
		for _, row := range rows {
			// Valid rows are still created after a bad one, so that a later row clashing with them (the same
			// unique value twice in one file) is reported too; the transaction drops them all.
			invalid, err := c.importRow(ctx, r, p, user, row.cells)
			if err != nil {
				return err
			}
			if invalid == nil {
				imported++
				continue
			}
			failed++
			if len(rowErrors) < csvMaxRowErrors {
				errs := map[string][]string{}
				for _, fe := range translateInputError(locale, labels, false, invalid).Fields {
					errs[fe.Field] = append(errs[fe.Field], fe.Messages...)
				}
				rowErrors = append(rowErrors, schema.CSVImportRowError{Line: row.line, Errors: errs})
			}
		}
		if failed > 0 {
			return &csvRowsFailed{schema.CSVImportFailed{Message: csvFailed.in(locale, failed), RowErrors: rowErrors, TotalErrors: failed}}
		}
		return nil
	})
	if failedRows, ok := errors.AsType[*csvRowsFailed](err); ok {
		return web.JSON(failedRows.body).WithStatus(http.StatusUnprocessableEntity)
	}
	if err != nil {
		return failOrOptionsError(err)
	}
	return web.JSON(schema.CSVImportResult{
		Imported:     imported,
		Notification: schema.Notification{Status: schema.NotificationSuccess, Title: csvImportedText.in(locale, imported, c.m.label)},
	})
}

// importRow checks and creates one row: nil when created, else its field errors. The row is sent to the
// create input as a form of its own (each cell as a form field), so the input reads it exactly as it reads
// a submitted form; it runs on ctx, inside the import's transaction.
func (c *compiledResource[M, U]) importRow(ctx context.Context, r *web.Request, p *Panel[U], user *U, cells map[string]string) (*web.InputError, error) {
	var vnErrs validation.Errors
	for _, f := range c.m.form.fields {
		if f.disabled || f.vnFormat == "" {
			continue
		}
		rawVal, ok := cells[f.name]
		if !ok || strings.TrimSpace(rawVal) == "" {
			continue
		}
		norm, err := normalizeVNText(f.vnFormat, f.phoneE164, rawVal)
		if err != nil {
			vnErrs.Add(f.name, vnErrorMessage(p.locale, f.vnFormat, f.label))
			continue
		}
		cells[f.name] = norm
	}
	if len(vnErrs) > 0 {
		return &web.InputError{Fields: vnErrs}, nil
	}
	form := url.Values{}
	body := map[string]jsontext.Value{}
	for name, value := range cells {
		form.Set(name, value)
		raw, err := json.Marshal(value)
		if err != nil {
			return nil, err
		}
		body[name] = raw
	}
	hr, err := http.NewRequestWithContext(ctx, http.MethodPost, r.URL.String(), strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	hr.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	hr.Header.Set("Accept", "application/json")
	row := web.NewRequest(hr)
	input := c.def.Create.newInput()
	if err := row.ValidateInto(input); err != nil {
		if invalid, ok := errors.AsType[*web.InputError](err); ok {
			return invalid, nil
		}
		return nil, err
	}
	if err := p.checkFieldRelations(ctx, user, c.m.form.fields, body); err != nil {
		if invalid, ok := errors.AsType[*web.InputError](err); ok {
			return invalid, nil
		}
		return nil, err
	}
	if err := p.checkFieldOptions(ctx, user, c.m.slug, c.m.form.fields, "", body, nil, false, preparedFields{}, ""); err != nil {
		if invalid, ok := errors.AsType[*web.InputError](err); ok {
			return invalid, nil
		}
		return nil, err
	}
	record, err := c.def.Create.create(ctx, user, input)
	if err != nil {
		return nil, err
	}
	if err := c.saveJoins(ctx, p, user, record, body); err != nil {
		return nil, err
	}
	if _, err := c.inScope(ctx, user, record); err != nil {
		if errors.Is(err, errForbidden) {
			return &web.InputError{Fields: validation.Errors{{Field: csvRowKey, Messages: []string{csvOutOfScope.in(p.locale)}}}}, nil
		}
		return nil, err
	}
	return nil, nil
}

// csvRow is one data row of an uploaded file: its line (the header is line 1) and its non-blank cells by
// column name.
type csvRow struct {
	line  int
	cells map[string]string
}

func csvFileError(message string) error {
	return &web.InputError{Fields: validation.Errors{{Field: "file", Messages: []string{message}}}}
}

// readCSVRows reads the data rows of an uploaded file. Whole-file problems are 422 on file.
func readCSVRows(locale Locale, spec schema.CSVImportSpec, contents []byte) ([]csvRow, error) {
	contents = bytes.TrimPrefix(contents, csvBOM)
	if !utf8.Valid(contents) {
		return nil, csvFileError(csvNotUTF8.in(locale))
	}
	records, ok := parseCSV(string(contents))
	if !ok {
		return nil, csvFileError(csvMalformed.in(locale))
	}
	if len(records) == 0 {
		return nil, csvFileError(csvNoRows.in(locale))
	}
	columns, problem := csvHeaderColumns(locale, spec, records[0])
	if problem != "" {
		return nil, csvFileError(problem)
	}
	var rows []csvRow
	for i, record := range records[1:] {
		blank := true
		for _, cell := range record {
			if strings.TrimSpace(cell) != "" {
				blank = false
				break
			}
		}
		if blank {
			continue
		}
		if len(rows) == spec.MaxRows {
			return nil, csvFileError(csvTooManyRows.in(locale, spec.MaxRows))
		}
		cells := map[string]string{}
		for j, cell := range record {
			if j < len(columns) && columns[j] != "" && strings.TrimSpace(cell) != "" {
				cells[columns[j]] = strings.TrimSpace(cell)
			}
		}
		rows = append(rows, csvRow{line: i + 2, cells: cells})
	}
	if len(rows) == 0 {
		return nil, csvFileError(csvNoRows.in(locale))
	}
	return rows, nil
}

// csvHeaderColumns is the column name of each header cell ("" for a blank one), or the problem with the
// header. A header names a column by its name or its template label, ignoring case; every required column
// must be there, and none twice.
func csvHeaderColumns(locale Locale, spec schema.CSVImportSpec, header []string) ([]string, string) {
	seen := map[string]bool{}
	columns := make([]string, len(header))
	for i, cell := range header {
		wanted := strings.TrimSpace(cell)
		if wanted == "" {
			continue
		}
		idx := slices.IndexFunc(spec.Columns, func(col schema.CSVImportColumn) bool {
			return strings.EqualFold(col.Name, wanted) || strings.EqualFold(strings.TrimSpace(col.Label), wanted)
		})
		if idx < 0 {
			return nil, csvUnknown.in(locale, wanted)
		}
		name := spec.Columns[idx].Name
		if seen[name] {
			return nil, csvDuplicate.in(locale, wanted)
		}
		seen[name] = true
		columns[i] = name
	}
	for _, col := range spec.Columns {
		if col.Required && !seen[col.Name] {
			return nil, csvMissing.in(locale, col.Label)
		}
	}
	return columns, ""
}

// parseCSV reads RFC 4180 CSV text: comma-separated cells, "-quoted cells that may hold commas, quotes
// (doubled) and line breaks, lines ended by CRLF, LF or CR. Unlike encoding/csv, a blank line is a record
// of its own, so that line numbers match a spreadsheet's rows. False when a quoted cell is never closed.
func parseCSV(contents string) ([][]string, bool) {
	var records [][]string
	var record []string
	var cell strings.Builder
	quoted, started := false, false
	runes := []rune(contents)
	for i := 0; i < len(runes); i++ {
		c := runes[i]
		next := rune(0)
		if i+1 < len(runes) {
			next = runes[i+1]
		}
		if quoted {
			switch {
			case c == '"' && next == '"':
				cell.WriteRune('"')
				i++
			case c == '"':
				quoted = false
			default:
				cell.WriteRune(c)
			}
			continue
		}
		switch {
		case c == '"' && cell.Len() == 0:
			quoted, started = true, true
		case c == ',':
			record = append(record, cell.String())
			cell.Reset()
			started = true
		case c == '\r' && next == '\n':
		case c == '\r' || c == '\n':
			record = append(record, cell.String())
			cell.Reset()
			records = append(records, record)
			record = nil
			started = false
		default:
			cell.WriteRune(c)
			started = true
		}
	}
	if quoted {
		return nil, false
	}
	if started {
		records = append(records, append(record, cell.String()))
	}
	return records, true
}

// writeCSVRecord appends one CSV line: cells holding a comma, a quote or a line break are quoted, quotes
// doubled.
func writeCSVRecord(out *bytes.Buffer, cells []string) {
	for i, cell := range cells {
		if i > 0 {
			out.WriteByte(',')
		}
		if strings.ContainsAny(cell, ",\"\n\r") {
			out.WriteByte('"')
			out.WriteString(strings.ReplaceAll(cell, `"`, `""`))
			out.WriteByte('"')
		} else {
			out.WriteString(cell)
		}
	}
	out.WriteString("\r\n")
}

// csvCell is the text of one exported cell: a badge's label, Có/Không for a boolean.
func csvCell(locale Locale, node schema.Column, value schema.Scalar) string {
	if value.IsNull() {
		return ""
	}
	if badge, ok := node.(schema.BadgeColumn); ok {
		raw := scalarText(value)
		for _, option := range badge.Options {
			if option.Value == raw {
				return csvDefuse(option.Label)
			}
		}
	}
	switch value.Kind() {
	case 't':
		return csvYes.in(locale)
	case 'f':
		return csvNo.in(locale)
	case '0':
		return string(value.Raw())
	}
	return csvDefuse(scalarText(value))
}

// csvDefuse makes a text cell a spreadsheet would run as a formula inert with a leading ': one that starts
// (after spaces) with =, +, -, @, a tab or a carriage return, unless it is a plain number such as -12.5. A
// phone number such as +84903123214 is quoted too, which also keeps Excel from turning it into a number.
func csvDefuse(cell string) string {
	start := strings.TrimLeft(cell, " ")
	if start != "" && strings.ContainsRune("=+-@\t\r", rune(start[0])) && !csvPlainNumber(start) {
		return "'" + cell
	}
	return cell
}

func csvPlainNumber(s string) bool {
	digits := strings.TrimPrefix(s, "-")
	whole, fraction, hasFraction := strings.Cut(digits, ".")
	allDigits := func(part string) bool {
		return part != "" && strings.Trim(part, "0123456789") == ""
	}
	return allDigits(whole) && (!hasFraction || allDigits(fraction))
}

// columnLabel is the label every column node carries.
func columnLabel(node schema.Column) string {
	return reflect.ValueOf(node).FieldByName("Label").String()
}

func csvDownload(filename string, contents []byte) *web.Response {
	return web.StreamDownload(filename, func(w io.Writer) error {
		_, err := w.Write(contents)
		return err
	}).WithHeader("Content-Type", csvContentType)
}
