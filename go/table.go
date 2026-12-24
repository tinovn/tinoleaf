package tinoleaf

import (
	"context"
	"reflect"

	"github.com/tinovn/tinoleaf/go/schema"
)

type beforeReorderDef struct {
	modelType reflect.Type
	userType  reflect.Type
	fn        any // func(ctx context.Context, user *U, records []*M) error
}

type tableRowActionEntry struct {
	builtin schema.RowActionType
	custom  RowActionDef
}

type tableBulkActionEntry struct {
	builtin schema.BulkActionType
	custom  BulkActionDef
}

// Table declares the list page of a resource: columns, filters, row, header and bulk actions, default sort
// and page size. Build it with NewTable in the resource's Table function.
type Table struct {
	columns             []Column
	filters             []Filter
	autoAdvancedFilters bool
	advancedFields      []*FilterField
	actions             []tableRowActionEntry
	bulkActions         []tableBulkActionEntry
	headerActions       []HeaderActionDef
	sortField           fieldRef
	sortDesc            bool
	reorderField        fieldRef
	beforeReorder       *beforeReorderDef
	perPage             int
	emptyState          *schema.EmptyState
	emptyAction         *schema.EmptyStateAction
	csvExport           CSVExportDef
	csvImport           CSVImportDef
	customizable        bool
	defaultDensity      schema.TableDensity
	defaultHidden       []string
	lockedColumns       []string
	tabs                []TableTabDef
	defaultTab          string
	savedViews          bool
	quickView           bool
}

// NewTable returns an empty table: 25 rows a page, newest record first.
func NewTable() *Table { return &Table{} }

// Column adds a column, shown in the order added.
func (t *Table) Column(c Column) *Table { t.columns = append(t.columns, c); return t }

// Filter adds a filter above the table.
func (t *Table) Filter(f Filter) *Table { t.filters = append(t.filters, f); return t }

// AdvancedFilters enables the sentence-based advanced filter builder (?rules=), automatically exposing
// non-sensitive table columns and filters as filterable fields. Extra or overridden fields can be
// declared with AdvancedFilterField or AdvancedFilterFields.
func (t *Table) AdvancedFilters() *Table {
	t.autoAdvancedFilters = true
	return t
}

// AdvancedFilterField adds (or overrides an auto-derived) field in the table's sentence-based advanced
// filter builder (?rules=).
func (t *Table) AdvancedFilterField(f *FilterField) *Table {
	t.advancedFields = append(t.advancedFields, f)
	return t
}

// AdvancedFilterFields adds multiple fields to the table's sentence-based advanced filter builder (?rules=).
// When called without AdvancedFilters(), only these explicit fields are exposed.
func (t *Table) AdvancedFilterFields(fields ...*FilterField) *Table {
	t.advancedFields = append(t.advancedFields, fields...)
	return t
}

// ViewAction adds the row action that opens the read-only view page (shown when CanView allows the row).
func (t *Table) ViewAction() *Table {
	t.actions = append(t.actions, tableRowActionEntry{builtin: schema.RowActionView})
	return t
}

// EditAction adds the row action that opens the edit page (shown when CanUpdate allows the row).
func (t *Table) EditAction() *Table {
	t.actions = append(t.actions, tableRowActionEntry{builtin: schema.RowActionEdit})
	return t
}

// DeleteAction adds the row action that deletes one record (shown when CanDelete allows the row).
func (t *Table) DeleteAction() *Table {
	t.actions = append(t.actions, tableRowActionEntry{builtin: schema.RowActionDelete})
	return t
}

// RestoreAction adds the row action that restores a soft-deleted record from the trash (shown on trashed
// rows when CanRestore allows the row). Requires Resource.SoftDelete.
func (t *Table) RestoreAction() *Table {
	t.actions = append(t.actions, tableRowActionEntry{builtin: schema.RowActionRestore})
	return t
}

// ForceDeleteAction adds the row action that permanently deletes a soft-deleted record (shown on trashed
// rows when CanForceDelete allows the row). Requires Resource.SoftDelete.
func (t *Table) ForceDeleteAction() *Table {
	t.actions = append(t.actions, tableRowActionEntry{builtin: schema.RowActionForceDelete})
	return t
}

// Action adds a custom row action (NewAction or NewActionWithInput), shown in declaration order.
func (t *Table) Action(a RowActionDef) *Table {
	t.actions = append(t.actions, tableRowActionEntry{custom: a})
	return t
}

// HeaderAction adds a custom button to the list page header (NewHeaderAction or NewHeaderActionWithInput).
func (t *Table) HeaderAction(a HeaderActionDef) *Table {
	t.headerActions = append(t.headerActions, a)
	return t
}

// BulkDeleteAction lets the user select rows and delete them at once; each record is still checked with
// CanDelete, and one refused record refuses the whole batch.
func (t *Table) BulkDeleteAction() *Table {
	t.bulkActions = append(t.bulkActions, tableBulkActionEntry{builtin: schema.BulkActionDelete})
	return t
}

// BulkRestoreAction lets the user restore selected soft-deleted rows at once; each record is checked with
// CanRestore. Requires Resource.SoftDelete.
func (t *Table) BulkRestoreAction() *Table {
	t.bulkActions = append(t.bulkActions, tableBulkActionEntry{builtin: schema.BulkActionRestore})
	return t
}

// BulkForceDeleteAction lets the user permanently delete selected rows at once; each record is checked with
// CanForceDelete. Requires Resource.SoftDelete.
func (t *Table) BulkForceDeleteAction() *Table {
	t.bulkActions = append(t.bulkActions, tableBulkActionEntry{builtin: schema.BulkActionForceDelete})
	return t
}

// BulkAction adds a custom action for selected rows (NewBulkAction or NewBulkActionWithInput).
func (t *Table) BulkAction(a BulkActionDef) *Table {
	t.bulkActions = append(t.bulkActions, tableBulkActionEntry{custom: a})
	return t
}

// DefaultSort sorts rows by field (a pointer such as &p.CreatedAt) when the request names no sort; without
// it, rows come newest key first.
func (t *Table) DefaultSort(field any, direction SortDirection) *Table {
	t.sortField = refOf(field)
	t.sortDesc = direction == Desc
	return t
}

// Reorderable enables drag-and-drop and keyboard row reordering, storing positions 1..n in the integer
// column field (such as &c.Position). When no sort query is active, _rows sorts by field ascending then key.
func (t *Table) Reorderable[T IntegerValue](field *T) *Table {
	t.reorderField = refOf(field)
	return t
}

// BeforeReorder registers a hook called inside the _reorder transaction with records in their requested
// new order, before positions are written. Return a *web.InputError or validation.Errors to reject with 422.
func (t *Table) BeforeReorder[M any, U any](fn func(ctx context.Context, user *U, records []*M) error) *Table {
	if fn == nil {
		t.beforeReorder = nil
		return t
	}
	t.beforeReorder = &beforeReorderDef{
		modelType: reflect.TypeFor[M](),
		userType:  reflect.TypeFor[U](),
		fn:        fn,
	}
	return t
}

// PerPage sets the rows per page: 10, 25 (the default), 50 or 100.
func (t *Table) PerPage(n int) *Table { t.perPage = n; return t }

// EmptyState sets what the table says when it has no row, such as "Chưa có sản phẩm"; description may be
// empty.
func (t *Table) EmptyState(title, description string) *Table {
	t.emptyState = &schema.EmptyState{Title: title, Description: description}
	return t
}

// EmptyAction adds a primary link button below the table's empty-state description. Requires EmptyState(..)
// on the same table; label must be 1 to 60 characters and url must satisfy the relative URL rule.
func (t *Table) EmptyAction(label, url string) *Table {
	t.emptyAction = &schema.EmptyStateAction{Label: label, URL: url}
	return t
}

// ExportCSV configures CSV export for this table. By default it exports the table's declared columns.
func (t *Table) ExportCSV(e CSVExportDef) *Table {
	t.csvExport = e
	return t
}

// ImportCSV configures CSV import for this table.
func (t *Table) ImportCSV(i CSVImportDef) *Table {
	t.csvImport = i
	return t
}

// Customizable enables the "Tùy chỉnh bảng" drawer (column visibility, order, and row density) with default density.
func (t *Table) Customizable() *Table {
	t.customizable = true
	t.defaultDensity = schema.TableDensityDefault
	return t
}

// CustomizableCompact enables the "Tùy chỉnh bảng" drawer with compact row density by default.
func (t *Table) CustomizableCompact() *Table {
	t.customizable = true
	t.defaultDensity = schema.TableDensityCompact
	return t
}

// DefaultHidden lists declared column names that start hidden until the user turns them on.
// Requires Customizable or CustomizableCompact on the same table (checked at boot).
func (t *Table) DefaultHidden(columns ...string) *Table {
	t.defaultHidden = append([]string(nil), columns...)
	return t
}

// LockedColumns overrides the columns that cannot be hidden in the customizer drawer
// (defaults to the first non-image declared column). Requires Customizable or CustomizableCompact.
func (t *Table) LockedColumns(columns ...string) *Table {
	t.lockedColumns = append([]string(nil), columns...)
	return t
}

// Tab appends one preset filter tab to the table's shortcuts bar (NewAllTableTab or NewTableTab).
func (t *Table) Tab(tab TableTabDef) *Table {
	t.tabs = append(t.tabs, tab)
	return t
}

// Tabs appends multiple preset filter tabs to the table's shortcuts bar.
func (t *Table) Tabs(tabs ...TableTabDef) *Table {
	t.tabs = append(t.tabs, tabs...)
	return t
}

// DefaultTab overrides the initially active preset tab slug when the URL omits ?tab= (defaults to the
// first declared tab).
func (t *Table) DefaultTab(slug string) *Table {
	t.defaultTab = slug
	return t
}

// SavedViews enables user-saved personal and team-shared shortcuts on this table.
// Requires Panel.SavedViews(..) to be enabled on the owning panel (checked at boot).
func (t *Table) SavedViews() *Table {
	t.savedViews = true
	return t
}

// QuickView enables the right-side quick-view drawer on the resource list page (?preview=<key>, schema/v1 1.20),
// reusing Resource.Infolist, CanView, and record header actions. Panel.Check verifies that Resource.Infolist is
// non-empty when enabled. Automatically stripped on embedded RelationManager and PageTable tables.
func (t *Table) QuickView() *Table {
	t.quickView = true
	return t
}

// SortDirection is the order of a sort.
type SortDirection int

const (
	// Asc sorts from smallest to largest.
	Asc SortDirection = iota
	// Desc sorts from largest to smallest.
	Desc
)
