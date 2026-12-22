package schema

// CSVExportSpec describes the CSV export configuration for a table when the current user may export.
type CSVExportSpec struct {
	Filename          string `json:"filename,omitempty"`
	MaxRows           int    `json:"max_rows"`
	CanExportUnmasked bool   `json:"can_export_unmasked,omitzero"`
}

// CSVImportColumn describes one column accepted by a table's CSV importer.
type CSVImportColumn struct {
	Name     string `json:"name"`
	Label    string `json:"label"`
	Required bool   `json:"required,omitzero"`
}

// CSVImportSpec describes the CSV import configuration for a table when the current user may import and create.
type CSVImportSpec struct {
	MaxRows int               `json:"max_rows"`
	MaxKB   int               `json:"max_kb"`
	Columns []CSVImportColumn `json:"columns"`
}

// CSVImportResult is the JSON body of 200 on POST {path}/_import/{resource} when every row succeeded.
type CSVImportResult struct {
	Imported     int          `json:"imported"`
	Notification Notification `json:"notification"`
}

// CSVImportRowError lists validation errors for one row of an imported CSV file (line 1 is the header).
type CSVImportRowError struct {
	Line   int                 `json:"line"`
	Errors map[string][]string `json:"errors"`
}

// CSVImportFailed is the JSON body of 422 on POST {path}/_import/{resource} when one or more rows failed validation.
type CSVImportFailed struct {
	Message     string              `json:"message"`
	RowErrors   []CSVImportRowError `json:"row_errors"`
	TotalErrors int                 `json:"total_errors"`
}
