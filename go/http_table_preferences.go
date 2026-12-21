package tinoleaf

import (
	"context"
	json "encoding/json/v2"
	"fmt"
	"io"
	"strings"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

var tablePrefPutLimit = rate.Per(30, time.Minute)

// resolveCustomizableTable resolves {table_key} (resource slug or page--{page}--{block}) in order:
// 404 panel.tablePreferences off -> 404 unknown or non-customizable table -> 403 permission denied.
func (p *Panel[U]) resolveCustomizableTable(ctx context.Context, user *U, tableKey string) (*compiledTable, error) {
	if !p.tablePreferences {
		return nil, errNotFound
	}
	if rest, ok := strings.CutPrefix(tableKey, "page--"); ok {
		for _, cp := range p.customPages {
			afterSlug, ok := strings.CutPrefix(rest, cp.slug+"--")
			if !ok {
				continue
			}
			block := cp.findTable(afterSlug)
			if block == nil {
				continue
			}
			ct := block.compiledTable()
			if ct == nil || !ct.customizable {
				return nil, errNotFound
			}
			allowedPage, err := cp.allows(ctx, user)
			if err != nil {
				return nil, err
			}
			if !allowedPage {
				return nil, errForbidden
			}
			allowedTable, err := block.canViewAny(ctx, user)
			if err != nil {
				return nil, err
			}
			if !allowedTable {
				return nil, errForbidden
			}
			return ct, nil
		}
		return nil, errNotFound
	}

	res := p.findResource(tableKey)
	if res == nil {
		return nil, errNotFound
	}
	ct := res.meta().table
	if ct == nil || !ct.customizable {
		return nil, errNotFound
	}
	allowed, err := res.canViewAny(ctx, user)
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, errForbidden
	}
	return ct, nil
}

func tablePrefInputError(field string, msg string) error {
	return &web.InputError{Fields: validation.Errors{{Field: field, Messages: []string{msg}}}}
}

func validateTablePrefPayload(raw map[string]any, ct *compiledTable, locale Locale) (schema.TablePreferencePayload, error) {
	for key := range raw {
		if key != "column_order" && key != "hidden_columns" && key != "density" {
			return schema.TablePreferencePayload{}, tablePrefInputError("body", textTablePrefInvalidPayload.in(locale))
		}
	}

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

	columnOrder, err := parseTablePrefColumnList(raw["column_order"], "column_order", declaredSet, nil, locale)
	if err != nil {
		return schema.TablePreferencePayload{}, err
	}
	hiddenColumns, err := parseTablePrefColumnList(raw["hidden_columns"], "hidden_columns", declaredSet, lockedSet, locale)
	if err != nil {
		return schema.TablePreferencePayload{}, err
	}
	if len(declared) > 0 && len(hiddenColumns) >= len(declared) {
		return schema.TablePreferencePayload{}, tablePrefInputError("hidden_columns", textTablePrefLockedColumn.in(locale))
	}

	rawDensity, ok := raw["density"].(string)
	if !ok {
		return schema.TablePreferencePayload{}, tablePrefInputError("density", textTablePrefInvalidDensity.in(locale))
	}
	var density schema.TableDensity
	switch schema.TableDensity(rawDensity) {
	case schema.TableDensityDefault:
		density = schema.TableDensityDefault
	case schema.TableDensityCompact:
		density = schema.TableDensityCompact
	default:
		return schema.TablePreferencePayload{}, tablePrefInputError("density", textTablePrefInvalidDensity.in(locale))
	}

	return schema.TablePreferencePayload{
		ColumnOrder:   columnOrder,
		HiddenColumns: hiddenColumns,
		Density:       density,
	}, nil
}

func parseTablePrefColumnList(val any, field string, declared, locked map[string]bool, locale Locale) ([]string, error) {
	items, ok := val.([]any)
	if !ok {
		return nil, tablePrefInputError(field, textTablePrefInvalidPayload.in(locale))
	}
	if len(items) > tablePrefMaxColumns {
		return nil, tablePrefInputError(field, textTablePrefTooManyColumns.in(locale))
	}
	seen := make(map[string]bool, len(items))
	out := make([]string, 0, len(items))
	for _, item := range items {
		name, ok := item.(string)
		if !ok {
			return nil, tablePrefInputError(field, textTablePrefInvalidPayload.in(locale))
		}
		if seen[name] {
			return nil, tablePrefInputError(field, textTablePrefDuplicateColumn.in(locale))
		}
		seen[name] = true
		if !declared[name] {
			return nil, tablePrefInputError(field, textTablePrefUnknownColumn.in(locale))
		}
		if locked != nil && locked[name] {
			return nil, tablePrefInputError(field, textTablePrefLockedColumn.in(locale))
		}
		out = append(out, name)
	}
	return out, nil
}

// tablePreferencesShow answers GET {path}/_table-preferences/{table_key}.
func (p *Panel[U]) tablePreferencesShow(r *web.Request) *web.Response {
	user := auth.User[U](r)
	tableKey := r.PathValue("table_key")
	ct, err := p.resolveCustomizableTable(r, user, tableKey)
	if err != nil {
		return web.Fail(err)
	}
	userID := (*user).AuthIdentifier()
	payload, err := loadTablePreference(r, p.id, userID, tableKey, ct)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(payload)
}

// tablePreferencesUpdate answers PUT {path}/_table-preferences/{table_key}.
func (p *Panel[U]) tablePreferencesUpdate(r *web.Request) *web.Response {
	user := auth.User[U](r)
	tableKey := r.PathValue("table_key")
	ct, err := p.resolveCustomizableTable(r, user, tableKey)
	if err != nil {
		return web.Fail(err)
	}
	userID := (*user).AuthIdentifier()

	if _, err := rate.Attempt(r, fmt.Sprintf("tinoleaf:%s:table-prefs:%s", p.id, userID), tablePrefPutLimit); err != nil {
		return web.Fail(err)
	}

	bodyBytes, err := io.ReadAll(io.LimitReader(r.Body, tablePrefMaxBodyBytes+1))
	if err != nil {
		return web.Fail(tablePrefInputError("body", textTablePrefInvalidPayload.in(p.locale)))
	}
	if len(bodyBytes) > tablePrefMaxBodyBytes {
		return web.Fail(tablePrefInputError("body", textTablePrefBodyTooLarge.in(p.locale)))
	}

	var raw map[string]any
	if err := json.Unmarshal(bodyBytes, &raw); err != nil || raw == nil {
		return web.Fail(tablePrefInputError("body", textTablePrefInvalidPayload.in(p.locale)))
	}
	payload, err := validateTablePrefPayload(raw, ct, p.locale)
	if err != nil {
		return web.Fail(err)
	}
	if err := saveTablePreference(r, p.id, userID, tableKey, payload); err != nil {
		return web.Fail(err)
	}
	return web.JSON(payload)
}

// tablePreferencesDestroy answers DELETE {path}/_table-preferences/{table_key}.
func (p *Panel[U]) tablePreferencesDestroy(r *web.Request) *web.Response {
	user := auth.User[U](r)
	tableKey := r.PathValue("table_key")
	if _, err := p.resolveCustomizableTable(r, user, tableKey); err != nil {
		return web.Fail(err)
	}
	userID := (*user).AuthIdentifier()
	if err := deleteTablePreference(r, p.id, userID, tableKey); err != nil {
		return web.Fail(err)
	}
	return web.NoContent()
}
