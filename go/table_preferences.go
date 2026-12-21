package tinoleaf

import (
	"context"
	json "encoding/json/v2"
	"slices"
	"time"

	"go.laravel.com/db"
	"go.laravel.com/model"
	lschema "go.laravel.com/schema"

	"github.com/tinovn/tinoleaf/go/schema"
)

// TablePreferencesTable is the database table created by CreateTablePreferencesTable.
const TablePreferencesTable = "tinoleaf_table_preferences"

const (
	tablePrefMaxBodyBytes = 16 * 1024
	tablePrefMaxColumns   = 64
)

// CreateTablePreferencesTable creates the tinoleaf_table_preferences table. Register it in
// database/migrations/migrations.go:
//
//	{Name: "2026_12_22_000001_create_tinoleaf_table_preferences_table", Run: tinoleaf.CreateTablePreferencesTable}
func CreateTablePreferencesTable(ctx context.Context) error {
	return lschema.Create(ctx, TablePreferencesTable, func(table *lschema.Blueprint) {
		table.ID()
		table.String("panel_id")
		table.String("user_id")
		table.String("table_key")
		table.Text("column_order")
		table.Text("hidden_columns")
		table.String("density")
		table.Timestamps()

		table.Unique("panel_id", "user_id", "table_key")
	})
}

// DropTablePreferencesTable drops tinoleaf_table_preferences if it exists.
func DropTablePreferencesTable(ctx context.Context) error {
	return lschema.DropIfExists(ctx, TablePreferencesTable)
}

type storedTablePreference struct {
	ID            int64
	PanelID       string
	UserID        string
	TableKey      string
	ColumnOrder   string
	HiddenColumns string
	Density       string
	CreatedAt     time.Time
	UpdatedAt     time.Time
}

func (storedTablePreference) TableName() string { return TablePreferencesTable }

func defaultTablePrefPayload(ct *compiledTable) schema.TablePreferencePayload {
	density := ct.defaultDensity
	if density == "" {
		density = schema.TableDensityDefault
	}
	hidden := slices.Clone(ct.defaultHidden)
	if hidden == nil {
		hidden = []string{}
	}
	order := ct.declaredColumnNames()
	if order == nil {
		order = []string{}
	}
	return schema.TablePreferencePayload{
		ColumnOrder:   order,
		HiddenColumns: hidden,
		Density:       density,
	}
}

func sanitizeStoredTablePref(ct *compiledTable, storedOrder, storedHidden []string, storedDensity string) schema.TablePreferencePayload {
	declared := ct.declaredColumnNames()
	declaredSet := make(map[string]bool, len(declared))
	for _, name := range declared {
		declaredSet[name] = true
	}
	locked := ct.resolvedLockedColumns()
	lockedSet := make(map[string]bool, len(locked))
	for _, name := range locked {
		lockedSet[name] = true
	}

	seenOrder := make(map[string]bool, len(declared))
	columnOrder := make([]string, 0, len(declared))
	for _, name := range storedOrder {
		if declaredSet[name] && !seenOrder[name] {
			seenOrder[name] = true
			columnOrder = append(columnOrder, name)
		}
	}
	for _, name := range declared {
		if !seenOrder[name] {
			seenOrder[name] = true
			columnOrder = append(columnOrder, name)
		}
	}

	seenHidden := make(map[string]bool, len(storedHidden))
	hiddenColumns := make([]string, 0, len(storedHidden))
	for _, name := range storedHidden {
		if declaredSet[name] && !lockedSet[name] && !seenHidden[name] {
			seenHidden[name] = true
			hiddenColumns = append(hiddenColumns, name)
		}
	}

	density := ct.defaultDensity
	if density == "" {
		density = schema.TableDensityDefault
	}
	switch schema.TableDensity(storedDensity) {
	case schema.TableDensityDefault:
		density = schema.TableDensityDefault
	case schema.TableDensityCompact:
		density = schema.TableDensityCompact
	}

	return schema.TablePreferencePayload{
		ColumnOrder:   columnOrder,
		HiddenColumns: hiddenColumns,
		Density:       density,
	}
}

func findTablePreference(ctx context.Context, panelID, userID, tableKey string) (*storedTablePreference, error) {
	rows, err := model.Query[storedTablePreference]().
		Where("panel_id", "=", panelID).
		Where("user_id", "=", userID).
		Where("table_key", "=", tableKey).
		Limit(1).
		Get(ctx)
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	return &rows[0], nil
}

func loadTablePreference(ctx context.Context, panelID, userID, tableKey string, ct *compiledTable) (schema.TablePreferencePayload, error) {
	row, err := findTablePreference(ctx, panelID, userID, tableKey)
	if err != nil {
		return schema.TablePreferencePayload{}, err
	}
	if row == nil {
		return defaultTablePrefPayload(ct), nil
	}
	var storedOrder []string
	var storedHidden []string
	_ = json.Unmarshal([]byte(row.ColumnOrder), &storedOrder)
	_ = json.Unmarshal([]byte(row.HiddenColumns), &storedHidden)
	return sanitizeStoredTablePref(ct, storedOrder, storedHidden, row.Density), nil
}

func saveTablePreference(ctx context.Context, panelID, userID, tableKey string, payload schema.TablePreferencePayload) error {
	orderBytes, err := json.Marshal(payload.ColumnOrder)
	if err != nil {
		return err
	}
	hiddenBytes, err := json.Marshal(payload.HiddenColumns)
	if err != nil {
		return err
	}

	existing, err := findTablePreference(ctx, panelID, userID, tableKey)
	if err != nil {
		return err
	}
	now := time.Now().UTC()
	if existing != nil {
		_, err = model.Query[storedTablePreference]().
			Where("id", "=", existing.ID).
			Update(ctx, db.Values{
				"column_order":   string(orderBytes),
				"hidden_columns": string(hiddenBytes),
				"density":        string(payload.Density),
				"updated_at":     now,
			})
		return err
	}
	rec := &storedTablePreference{
		PanelID:       panelID,
		UserID:        userID,
		TableKey:      tableKey,
		ColumnOrder:   string(orderBytes),
		HiddenColumns: string(hiddenBytes),
		Density:       string(payload.Density),
		CreatedAt:     now,
		UpdatedAt:     now,
	}
	return model.Create(ctx, rec)
}

func deleteTablePreference(ctx context.Context, panelID, userID, tableKey string) error {
	_, err := model.Query[storedTablePreference]().
		Where("panel_id", "=", panelID).
		Where("user_id", "=", userID).
		Where("table_key", "=", tableKey).
		Delete(ctx)
	return err
}
