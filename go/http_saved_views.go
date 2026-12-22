package tinoleaf

import (
	"bytes"
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"io"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"go.laravel.com/auth"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

var (
	tabCountsLimit       = rate.Per(60, time.Minute)
	savedViewsWriteLimit = rate.Per(20, time.Minute)
)

func savedViewInputError(field, msg string) error {
	return &web.InputError{Fields: validation.Errors{{Field: field, Messages: []string{msg}}}}
}

func parseSavedViewID(raw string) (int64, bool) {
	if raw == "" || (len(raw) > 1 && raw[0] == '0') {
		return 0, false
	}
	for i := range len(raw) {
		if raw[i] < '0' || raw[i] > '9' {
			return 0, false
		}
	}
	id, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || id <= 0 {
		return 0, false
	}
	return id, true
}

func isJSONNull(raw jsontext.Value) bool {
	return len(bytes.TrimSpace(raw)) == 4 && string(bytes.TrimSpace(raw)) == "null"
}

func validateSavedViewName(raw jsontext.Value, has bool, locale Locale) (string, error) {
	if !has || isJSONNull(raw) {
		return "", savedViewInputError("name", textSavedViewNameRequired.in(locale))
	}
	var name string
	if err := json.Unmarshal(raw, &name); err != nil {
		return "", savedViewInputError("name", textSavedViewNameRequired.in(locale))
	}
	trimmed := strings.TrimSpace(name)
	n := utf8.RuneCountInString(trimmed)
	if n < 1 || n > savedViewsMaxNameChars {
		return "", savedViewInputError("name", textSavedViewNameRequired.in(locale))
	}
	return trimmed, nil
}

func parseSavedViewColumnList(raw jsontext.Value, field string, declared, locked map[string]bool, locale Locale) ([]string, error) {
	var items []string
	if err := json.Unmarshal(raw, &items); err != nil {
		return nil, savedViewInputError(field, textTablePrefInvalidPayload.in(locale))
	}
	if len(items) > tablePrefMaxColumns {
		return nil, savedViewInputError(field, textTablePrefTooManyColumns.in(locale))
	}
	seen := make(map[string]bool, len(items))
	out := make([]string, 0, len(items))
	for _, name := range items {
		if seen[name] {
			return nil, savedViewInputError(field, textTablePrefDuplicateColumn.in(locale))
		}
		seen[name] = true
		if !declared[name] {
			return nil, savedViewInputError(field, textTablePrefUnknownColumn.in(locale))
		}
		if locked != nil && locked[name] {
			return nil, savedViewInputError(field, textTablePrefLockedColumn.in(locale))
		}
		out = append(out, name)
	}
	return out, nil
}

func (p *Panel[U]) resolveSavedViewsResource(ctx context.Context, user *U, slug string) (resourceRuntime[U], *compiledTable, error) {
	if !p.hasSavedViews() {
		return nil, nil, errNotFound
	}
	res := p.findResource(slug)
	if res == nil {
		return nil, nil, errNotFound
	}
	ct := res.meta().table
	if ct == nil || !ct.savedViews {
		return nil, nil, errNotFound
	}
	allowed, err := res.canViewAny(ctx, user)
	if err != nil {
		return nil, nil, err
	}
	if !allowed {
		return nil, nil, errForbidden
	}
	return res, ct, nil
}

func peekRequestedIsShared(bodyBytes []byte) bool {
	if len(bodyBytes) == 0 || len(bodyBytes) > savedViewsMaxBodyBytes {
		return false
	}
	var peek struct {
		IsShared *bool `json:"is_shared"`
	}
	if err := json.Unmarshal(bodyBytes, &peek, json.RejectUnknownMembers(false)); err != nil {
		return false
	}
	return peek.IsShared != nil && *peek.IsShared
}

func decodeSavedViewBodyObject(bodyBytes []byte, bodyErr error, locale Locale) (map[string]jsontext.Value, error) {
	if bodyErr != nil {
		return nil, savedViewInputError("body", textSavedViewInvalidPayload.in(locale))
	}
	if len(bodyBytes) > savedViewsMaxBodyBytes {
		return nil, savedViewInputError("body", textSavedViewBodyTooLarge.in(locale))
	}
	trimmed := bytes.TrimSpace(bodyBytes)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return nil, savedViewInputError("body", textSavedViewInvalidPayload.in(locale))
	}
	var raw map[string]jsontext.Value
	if err := json.Unmarshal(trimmed, &raw); err != nil || raw == nil {
		return nil, savedViewInputError("body", textSavedViewInvalidPayload.in(locale))
	}
	return raw, nil
}

func (c *compiledResource[M, U]) tabCounts(ctx context.Context, user *U) (schema.TabCountsResponse, error) {
	counts := make(map[string]uint64)
	for _, tab := range c.m.table.tabs {
		if !tab.schema.Badge {
			continue
		}
		builder := c.query(ctx, user, scopeLive)
		if !tab.schema.IsAll {
			builder = applyTableTab[M, U](tab, builder, user)
		}
		n, err := builder.Count(ctx)
		if err != nil {
			return schema.TabCountsResponse{}, err
		}
		if n < 0 {
			n = 0
		}
		counts[tab.schema.Slug] = uint64(n)
	}
	return schema.TabCountsResponse{Counts: counts}, nil
}

func (c *compiledResource[M, U]) validateSavedViewState(
	ctx context.Context,
	p *Panel[U],
	user *U,
	rawState jsontext.Value,
) (schema.SavedViewState, error) {
	locale := p.locale
	trimmed := bytes.TrimSpace(rawState)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return schema.SavedViewState{}, savedViewInputError("state", textSavedViewInvalidPayload.in(locale))
	}
	var obj map[string]jsontext.Value
	if err := json.Unmarshal(trimmed, &obj); err != nil || obj == nil {
		return schema.SavedViewState{}, savedViewInputError("state", textSavedViewInvalidPayload.in(locale))
	}
	for key := range obj {
		switch key {
		case "tab", "q", "filters", "rules", "sort", "dir", "column_order", "hidden_columns":
		default:
			return schema.SavedViewState{}, savedViewInputError("state", textSavedViewInvalidPayload.in(locale))
		}
	}

	table := c.m.table

	var tab string
	if rawTab, ok := obj["tab"]; ok && !isJSONNull(rawTab) {
		var slug string
		if err := json.Unmarshal(rawTab, &slug); err != nil {
			return schema.SavedViewState{}, savedViewInputError("tab", textUnknownTab.in(locale))
		}
		if slug != "" {
			if !slices.ContainsFunc(table.tabs, func(t compiledTableTab) bool { return t.schema.Slug == slug }) {
				return schema.SavedViewState{}, savedViewInputError("tab", textUnknownTab.in(locale))
			}
			tab = slug
		}
	}

	var q string
	if rawQ, ok := obj["q"]; ok && !isJSONNull(rawQ) {
		var s string
		if err := json.Unmarshal(rawQ, &s); err != nil {
			return schema.SavedViewState{}, savedViewInputError("q", textSavedViewInvalidPayload.in(locale))
		}
		if utf8.RuneCountInString(s) > maxQueryChars {
			return schema.SavedViewState{}, savedViewInputError("q", textSearchTooLong.in(locale))
		}
		if tq := strings.TrimSpace(s); tq != "" {
			q = tq
		}
	}

	loc, locOK := loadPanelLocation(p.timezone)

	var filters map[string]string
	if rawFilters, ok := obj["filters"]; ok && !isJSONNull(rawFilters) {
		ft := bytes.TrimSpace(rawFilters)
		if len(ft) == 0 || ft[0] != '{' {
			return schema.SavedViewState{}, savedViewInputError("filters", textSavedViewInvalidPayload.in(locale))
		}
		var fmap map[string]jsontext.Value
		if err := json.Unmarshal(ft, &fmap); err != nil || fmap == nil {
			return schema.SavedViewState{}, savedViewInputError("filters", textSavedViewInvalidPayload.in(locale))
		}
		for name, rawVal := range fmap {
			if isJSONNull(rawVal) {
				continue
			}
			var valStr string
			if err := json.Unmarshal(rawVal, &valStr); err != nil {
				return schema.SavedViewState{}, savedViewInputError("filter."+name, textUnknownFilter.in(locale))
			}
			if valStr == "" {
				continue
			}
			if utf8.RuneCountInString(valStr) > 200 {
				return schema.SavedViewState{}, savedViewInputError("filter."+name, textUnknownFilter.in(locale))
			}
			matched := false
			isDateRangeEmpty := false
			for _, f := range table.filters {
				if f.name == name {
					if locOK {
						_, matched = evaluateTableFilter(c.query(ctx, user, scopeLive), f, c.m.model.Table+"."+f.source.Name, loc, valStr)
						if f.dateRange && valStr == ".." {
							isDateRangeEmpty = true
						}
					}
					break
				}
			}
			if !matched {
				return schema.SavedViewState{}, savedViewInputError("filter."+name, textUnknownFilter.in(locale))
			}
			if !isDateRangeEmpty {
				if filters == nil {
					filters = make(map[string]string)
				}
				filters[name] = valStr
			}
		}
	}

	var rules *schema.FilterQuery
	if rawRules, ok := obj["rules"]; ok && !isJSONNull(rawRules) {
		if !locOK {
			return schema.SavedViewState{}, savedViewInputError("rules", textInvalidFilterRules.in(locale))
		}
		var parsed schema.FilterQuery
		if err := json.Unmarshal(rawRules, &parsed, json.RejectUnknownMembers(true)); err != nil {
			return schema.SavedViewState{}, savedViewInputError("rules", textInvalidFilterRules.in(locale))
		}
		encoded, err := json.Marshal(parsed)
		if err != nil || len(encoded) > maxRulesBytes {
			return schema.SavedViewState{}, savedViewInputError("rules", textInvalidFilterRules.in(locale))
		}
		_, validRules, err := evaluateFilterRules[M, U](ctx, p, user, c.m.model.Table, table, []string{string(encoded)}, loc, c.query(ctx, user, scopeLive))
		if err != nil {
			return schema.SavedViewState{}, err
		}
		if !validRules {
			return schema.SavedViewState{}, savedViewInputError("rules", textInvalidFilterRules.in(locale))
		}
		rules = &parsed
	}

	var sort string
	if rawSort, ok := obj["sort"]; ok && !isJSONNull(rawSort) {
		var name string
		if err := json.Unmarshal(rawSort, &name); err != nil {
			return schema.SavedViewState{}, savedViewInputError("sort", textUnknownSort.in(locale))
		}
		if name != "" {
			var matched *compiledColumn
			for i := range table.columns {
				col := &table.columns[i]
				if col.sortable && col.name == name {
					matched = col
					break
				}
			}
			if matched == nil {
				for i := range table.columns {
					col := &table.columns[i]
					if col.sortable && col.relation != nil && col.source.Name == name {
						matched = col
						break
					}
				}
			}
			if matched == nil {
				return schema.SavedViewState{}, savedViewInputError("sort", textUnknownSort.in(locale))
			}
			if matched.relation != nil {
				target := p.resourceOf(matched.relation.target.Type)
				allowed := false
				if target != nil {
					var err error
					allowed, err = target.canViewAny(ctx, user)
					if err != nil {
						return schema.SavedViewState{}, err
					}
				}
				if !allowed {
					return schema.SavedViewState{}, savedViewInputError("sort", textUnknownSort.in(locale))
				}
			}
			sort = matched.name
		}
	}

	var dir schema.SortDirection
	if rawDir, ok := obj["dir"]; ok && !isJSONNull(rawDir) {
		var s string
		if err := json.Unmarshal(rawDir, &s); err != nil {
			return schema.SavedViewState{}, savedViewInputError("dir", textUnknownDirection.in(locale))
		}
		switch s {
		case "":
		case "asc":
			dir = schema.SortAsc
		case "desc":
			dir = schema.SortDesc
		default:
			return schema.SavedViewState{}, savedViewInputError("dir", textUnknownDirection.in(locale))
		}
	}

	declared := table.declaredColumnNames()
	declaredSet := make(map[string]bool, len(declared))
	for _, name := range declared {
		declaredSet[name] = true
	}
	locked := table.resolvedLockedColumns()
	lockedSet := make(map[string]bool, len(locked))
	for _, name := range locked {
		lockedSet[name] = true
	}

	var columnOrder []string
	if rawOrder, ok := obj["column_order"]; ok && !isJSONNull(rawOrder) {
		var err error
		columnOrder, err = parseSavedViewColumnList(rawOrder, "column_order", declaredSet, nil, locale)
		if err != nil {
			return schema.SavedViewState{}, err
		}
	}

	var hiddenColumns []string
	if rawHidden, ok := obj["hidden_columns"]; ok && !isJSONNull(rawHidden) {
		var err error
		hiddenColumns, err = parseSavedViewColumnList(rawHidden, "hidden_columns", declaredSet, lockedSet, locale)
		if err != nil {
			return schema.SavedViewState{}, err
		}
		if len(declared) > 0 && len(hiddenColumns) >= len(declared) {
			return schema.SavedViewState{}, savedViewInputError("hidden_columns", textTablePrefLockedColumn.in(locale))
		}
	}

	return schema.SavedViewState{
		Tab:           tab,
		Q:             q,
		Filters:       filters,
		Rules:         rules,
		Sort:          sort,
		Dir:           dir,
		ColumnOrder:   columnOrder,
		HiddenColumns: hiddenColumns,
	}, nil
}

// tabCountsOf answers GET {path}/_tab-counts/{resource}.
func (p *Panel[U]) tabCountsOf(r *web.Request) *web.Response {
	user := auth.User[U](r)
	slug := r.PathValue("resource")
	res := p.findResource(slug)
	if res == nil || res.meta().table == nil || !res.meta().table.hasBadgeTabs() {
		return web.Fail(errNotFound)
	}
	allowed, err := res.canViewAny(r, user)
	if err != nil || !allowed {
		return web.Fail(forbiddenOr(err))
	}
	userID := (*user).AuthIdentifier()
	if _, err := rate.Attempt(r, fmt.Sprintf("tinoleaf:%s:tab-counts:%s", p.id, userID), tabCountsLimit); err != nil {
		return web.Fail(err)
	}
	resp, err := res.tabCounts(r, user)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(resp)
}

// savedViewsIndex answers GET {path}/_views/{resource}.
func (p *Panel[U]) savedViewsIndex(r *web.Request) *web.Response {
	user := auth.User[U](r)
	slug := r.PathValue("resource")
	_, ct, err := p.resolveSavedViewsResource(r, user, slug)
	if err != nil {
		return web.Fail(err)
	}
	userID := (*user).AuthIdentifier()
	items, err := listSavedViewsForUser(r, p, user, userID, slug, ct)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(schema.SavedViewsListResponse{Items: items})
}

// savedViewsStore answers POST {path}/_views/{resource}.
func (p *Panel[U]) savedViewsStore(r *web.Request) *web.Response {
	user := auth.User[U](r)
	slug := r.PathValue("resource")
	res, ct, err := p.resolveSavedViewsResource(r, user, slug)
	if err != nil {
		return web.Fail(err)
	}
	userID := (*user).AuthIdentifier()
	canShare, err := p.canShareViews(r, user)
	if err != nil {
		return web.Fail(err)
	}

	bodyBytes, bodyErr := io.ReadAll(io.LimitReader(r.Body, savedViewsMaxBodyBytes+1))
	if peekRequestedIsShared(bodyBytes) && !canShare {
		return web.Fail(errForbidden)
	}

	if _, err := rate.Attempt(r, fmt.Sprintf("tinoleaf:%s:saved-views:%s", p.id, userID), savedViewsWriteLimit); err != nil {
		return web.Fail(err)
	}

	raw, err := decodeSavedViewBodyObject(bodyBytes, bodyErr, p.locale)
	if err != nil {
		return web.Fail(err)
	}

	isShared := false
	if rawShared, ok := raw["is_shared"]; ok {
		if err := json.Unmarshal(rawShared, &isShared); err != nil {
			return web.Fail(savedViewInputError("is_shared", textSavedViewInvalidPayload.in(p.locale)))
		}
		if isShared && !canShare {
			return web.Fail(errForbidden)
		}
	}

	for key := range raw {
		switch key {
		case "name", "is_shared", "state":
		default:
			return web.Fail(savedViewInputError("body", textSavedViewInvalidPayload.in(p.locale)))
		}
	}

	rawName, hasName := raw["name"]
	name, err := validateSavedViewName(rawName, hasName, p.locale)
	if err != nil {
		return web.Fail(err)
	}

	rawState, hasState := raw["state"]
	if !hasState || isJSONNull(rawState) {
		return web.Fail(savedViewInputError("state", textSavedViewInvalidPayload.in(p.locale)))
	}
	state, err := res.validateSavedViewState(r, p, user, rawState)
	if err != nil {
		return web.Fail(err)
	}

	ownerCount, err := countSavedViewsForOwner(r, p.id, slug, userID)
	if err != nil {
		return web.Fail(err)
	}
	if ownerCount >= savedViewsMaxPerUserResource {
		return web.Fail(savedViewInputError("name", textSavedViewLimitReached.in(p.locale)))
	}
	if isShared {
		sharedCount, err := countSharedSavedViews(r, p.id, slug)
		if err != nil {
			return web.Fail(err)
		}
		if sharedCount >= savedViewsMaxSharedPerResource {
			return web.Fail(savedViewInputError("name", textSavedViewLimitReached.in(p.locale)))
		}
	}

	row, err := insertSavedView(r, p.id, slug, userID, name, isShared, state)
	if err != nil {
		return web.Fail(err)
	}
	item, err := toSavedViewItem(r, p, user, userID, canShare, ct, row)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(item).WithStatus(201)
}

// savedViewsUpdate answers PATCH {path}/_views/{resource}/{id}.
func (p *Panel[U]) savedViewsUpdate(r *web.Request) *web.Response {
	user := auth.User[U](r)
	slug := r.PathValue("resource")
	res, ct, err := p.resolveSavedViewsResource(r, user, slug)
	if err != nil {
		return web.Fail(err)
	}
	userID := (*user).AuthIdentifier()

	id, ok := parseSavedViewID(r.PathValue("id"))
	if !ok {
		return web.Fail(errNotFound)
	}
	stored, err := findSavedViewInResource(r, p.id, slug, id)
	if err != nil {
		return web.Fail(err)
	}
	if stored == nil {
		return web.Fail(errNotFound)
	}
	if !stored.IsShared && stored.OwnerID != userID {
		return web.Fail(errNotFound)
	}

	canShare, err := p.canShareViews(r, user)
	if err != nil {
		return web.Fail(err)
	}
	if stored.IsShared && !canShare {
		return web.Fail(errForbidden)
	}

	bodyBytes, bodyErr := io.ReadAll(io.LimitReader(r.Body, savedViewsMaxBodyBytes+1))
	if peekRequestedIsShared(bodyBytes) && !canShare {
		return web.Fail(errForbidden)
	}

	if _, err := rate.Attempt(r, fmt.Sprintf("tinoleaf:%s:saved-views:%s", p.id, userID), savedViewsWriteLimit); err != nil {
		return web.Fail(err)
	}

	raw, err := decodeSavedViewBodyObject(bodyBytes, bodyErr, p.locale)
	if err != nil {
		return web.Fail(err)
	}

	nextShared := stored.IsShared
	if rawShared, hasShared := raw["is_shared"]; hasShared {
		if err := json.Unmarshal(rawShared, &nextShared); err != nil {
			return web.Fail(savedViewInputError("is_shared", textSavedViewInvalidPayload.in(p.locale)))
		}
		if nextShared && !canShare {
			return web.Fail(errForbidden)
		}
	}

	for key := range raw {
		switch key {
		case "name", "is_shared", "state", "position":
		default:
			return web.Fail(savedViewInputError("body", textSavedViewInvalidPayload.in(p.locale)))
		}
	}

	nextName := stored.Name
	if rawName, hasName := raw["name"]; hasName {
		nextName, err = validateSavedViewName(rawName, true, p.locale)
		if err != nil {
			return web.Fail(err)
		}
	}

	if nextShared && !stored.IsShared {
		sharedCount, err := countSharedSavedViews(r, p.id, slug)
		if err != nil {
			return web.Fail(err)
		}
		if sharedCount >= savedViewsMaxSharedPerResource {
			return web.Fail(savedViewInputError("is_shared", textSavedViewLimitReached.in(p.locale)))
		}
	}

	nextStateJSON := stored.State
	if rawState, hasState := raw["state"]; hasState {
		if isJSONNull(rawState) {
			return web.Fail(savedViewInputError("state", textSavedViewInvalidPayload.in(p.locale)))
		}
		validated, err := res.validateSavedViewState(r, p, user, rawState)
		if err != nil {
			return web.Fail(err)
		}
		stateBytes, err := json.Marshal(validated)
		if err != nil {
			return web.Fail(err)
		}
		nextStateJSON = string(stateBytes)
	}

	nextPosition := stored.Position
	if rawPos, hasPos := raw["position"]; hasPos {
		if isJSONNull(rawPos) {
			return web.Fail(savedViewInputError("position", textSavedViewInvalidPayload.in(p.locale)))
		}
		var pos int
		if err := json.Unmarshal(rawPos, &pos); err != nil || pos < 0 || pos > 10_000 {
			return web.Fail(savedViewInputError("position", textSavedViewInvalidPayload.in(p.locale)))
		}
		nextPosition = pos
	}

	updated, err := updateSavedView(r, stored.ID, nextName, nextShared, nextStateJSON, nextPosition)
	if err != nil {
		return web.Fail(err)
	}
	item, err := toSavedViewItem(r, p, user, userID, canShare, ct, updated)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(item)
}

// savedViewsDestroy answers DELETE {path}/_views/{resource}/{id}.
func (p *Panel[U]) savedViewsDestroy(r *web.Request) *web.Response {
	user := auth.User[U](r)
	slug := r.PathValue("resource")
	if _, _, err := p.resolveSavedViewsResource(r, user, slug); err != nil {
		return web.Fail(err)
	}
	userID := (*user).AuthIdentifier()

	id, ok := parseSavedViewID(r.PathValue("id"))
	if !ok {
		return web.Fail(errNotFound)
	}
	stored, err := findSavedViewInResource(r, p.id, slug, id)
	if err != nil {
		return web.Fail(err)
	}
	if stored == nil {
		return web.Fail(errNotFound)
	}
	if !stored.IsShared && stored.OwnerID != userID {
		return web.Fail(errNotFound)
	}
	if stored.IsShared {
		canShare, err := p.canShareViews(r, user)
		if err != nil {
			return web.Fail(err)
		}
		if !canShare {
			return web.Fail(errForbidden)
		}
	}

	if err := deleteSavedView(r, stored.ID); err != nil {
		return web.Fail(err)
	}
	return web.NoContent()
}
