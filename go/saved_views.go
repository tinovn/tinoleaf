package tinoleaf

import (
	"context"
	json "encoding/json/v2"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"
	lschema "go.laravel.com/schema"

	"github.com/tinovn/tinoleaf/go/schema"
)

// SavedViewsTable is the database table created by CreateSavedViewsTable (schema/v1 1.16).
const SavedViewsTable = "tinoleaf_saved_views"

const (
	savedViewsMaxBodyBytes         = 16 * 1024
	savedViewsMaxNameChars         = 60
	savedViewsMaxPerUserResource   = 50
	savedViewsMaxSharedPerResource = 50
	savedViewsMaxTabsPerTable      = 12
)

// CreateSavedViewsTable creates the tinoleaf_saved_views table. Register it in
// database/migrations/migrations.go:
//
//	{Name: "2026_12_22_000002_create_tinoleaf_saved_views_table", Run: tinoleaf.CreateSavedViewsTable}
func CreateSavedViewsTable(ctx context.Context) error {
	return lschema.Create(ctx, SavedViewsTable, func(table *lschema.Blueprint) {
		table.ID()
		table.String("panel_id")
		table.String("resource")
		table.String("owner_id")
		table.String("name")
		table.Boolean("is_shared").Default(false)
		table.Text("state")
		table.Integer("position").Default(0)
		table.Timestamps()

		table.Index("panel_id", "resource", "is_shared", "position")
		table.Index("panel_id", "resource", "owner_id", "position")
	})
}

// DropSavedViewsTable drops tinoleaf_saved_views if it exists.
func DropSavedViewsTable(ctx context.Context) error {
	return lschema.DropIfExists(ctx, SavedViewsTable)
}

// SavedViews configures personal and team-shared table shortcuts on a Panel.
// By default, CanShare denies every user until explicitly configured with CanShare(..).
type SavedViews[U auth.Authenticatable] struct {
	canShare auth.Ability[U]
}

// NewSavedViews creates a SavedViews configuration where personal shortcuts are enabled on opt-in
// tables and team sharing is denied by default.
func NewSavedViews[U auth.Authenticatable]() *SavedViews[U] {
	return &SavedViews[U]{}
}

// CanShare sets the policy deciding who may create, update, or delete team-shared shortcuts.
func (s *SavedViews[U]) CanShare(ability auth.Ability[U]) *SavedViews[U] {
	s.canShare = ability
	return s
}

func (s *SavedViews[U]) allowsShare(ctx context.Context, user *U) (bool, error) {
	if s == nil || s.canShare == nil {
		return false, nil
	}
	return allowed(ctx, user, s.canShare)
}

// TableTabDef is a developer-defined preset filter tab added to a Table via Table.Tab or Table.Tabs.
// Build one with NewAllTableTab or NewTableTab.
type TableTabDef interface {
	tableTabDef() compiledTableTab
}

type compiledTableTab struct {
	schema    schema.TableTabSpec
	modelType reflect.Type
	userType  reflect.Type
	hasQuery  bool
	narrowFn  any // func(*model.Builder[M], *U) *model.Builder[M]
	nilEntry  bool
}

// TableTab declares one developer-defined preset filter tab in a table's shortcuts bar (schema/v1 1.16).
type TableTab[M any, U auth.Authenticatable] struct {
	slug       string
	label      string
	icon       schema.Icon
	badge      bool
	badgeColor schema.Color
	isAll      bool
	queryFn    func(q *model.Builder[M], user *U) *model.Builder[M]
}

// NewAllTableTab declares the unfiltered "All" tab (slug "all", is_all: true).
func NewAllTableTab[M any, U auth.Authenticatable](label string) *TableTab[M, U] {
	return &TableTab[M, U]{
		slug:  "all",
		label: label,
		isAll: true,
	}
}

// NewTableTab declares a preset filter tab with URL slug (?tab=<slug>) and visible label.
// Non-all tabs must provide a narrowing callback via .Query(..).
func NewTableTab[M any, U auth.Authenticatable](slug, label string) *TableTab[M, U] {
	return &TableTab[M, U]{
		slug:  slug,
		label: label,
	}
}

// Query sets the server-side narrowing callback applied after Resource.Query(ctx, user).
func (t *TableTab[M, U]) Query(fn func(q *model.Builder[M], user *U) *model.Builder[M]) *TableTab[M, U] {
	t.queryFn = fn
	return t
}

// Icon sets an optional two-tone icon shown before the tab label.
func (t *TableTab[M, U]) Icon(icon schema.Icon) *TableTab[M, U] {
	t.icon = icon
	return t
}

// Badge enables the asynchronous live record count badge loaded from GET {path}/_tab-counts/{resource}.
func (t *TableTab[M, U]) Badge() *TableTab[M, U] {
	t.badge = true
	return t
}

// BadgeColor sets the semantic tone of the asynchronous count badge.
func (t *TableTab[M, U]) BadgeColor(color schema.Color) *TableTab[M, U] {
	t.badgeColor = color
	return t
}

func (t *TableTab[M, U]) tableTabDef() compiledTableTab {
	if t == nil {
		return compiledTableTab{nilEntry: true}
	}
	return compiledTableTab{
		schema: schema.TableTabSpec{
			Slug:       t.slug,
			Label:      t.label,
			Icon:       t.icon,
			Badge:      t.badge,
			BadgeColor: t.badgeColor,
			IsAll:      t.isAll,
		},
		modelType: reflect.TypeFor[M](),
		userType:  reflect.TypeFor[U](),
		hasQuery:  t.queryFn != nil,
		narrowFn:  t.queryFn,
	}
}

func applyTableTab[M any, U auth.Authenticatable](tab compiledTableTab, builder *model.Builder[M], user *U) *model.Builder[M] {
	if tab.schema.IsAll || tab.narrowFn == nil {
		return builder
	}
	fn, ok := tab.narrowFn.(func(*model.Builder[M], *U) *model.Builder[M])
	if !ok || fn == nil {
		return builder
	}
	// In parentheses, so an OrWhere inside the tab cannot reach past Query(user) or the soft-delete scope.
	return builder.WhereGroup(func(g *model.Builder[M]) *model.Builder[M] {
		if next := fn(g, user); next != nil {
			return next
		}
		return g
	})
}

type storedSavedView struct {
	ID        int64
	PanelID   string
	Resource  string
	OwnerID   string
	Name      string
	IsShared  bool
	State     string
	Position  int
	CreatedAt time.Time
	UpdatedAt time.Time
}

func (storedSavedView) TableName() string { return SavedViewsTable }

// sanitizeStoredSavedViewState drops stale tabs, filters, advanced filter rules, sorts, or columns
// so schema evolution across deploys never breaks GET /_views/{resource}.
func sanitizeStoredSavedViewState[U auth.Authenticatable](
	ctx context.Context,
	p *Panel[U],
	user *U,
	ct *compiledTable,
	stored schema.SavedViewState,
) (schema.SavedViewState, error) {
	var tab string
	if stored.Tab != "" && slices.ContainsFunc(ct.tabs, func(t compiledTableTab) bool { return t.schema.Slug == stored.Tab }) {
		tab = stored.Tab
	}

	var q string
	if trimmed := strings.TrimSpace(stored.Q); trimmed != "" && utf8.RuneCountInString(trimmed) <= maxQueryChars {
		q = trimmed
	}

	declaredFilters := make(map[string]bool, len(ct.filters))
	for _, f := range ct.filters {
		declaredFilters[f.name] = true
	}
	var filters map[string]string
	for k, v := range stored.Filters {
		if v != "" && v != ".." && utf8.RuneCountInString(v) <= 200 && declaredFilters[k] {
			if filters == nil {
				filters = make(map[string]string)
			}
			filters[k] = v
		}
	}

	allowedAdv := make(map[string]bool, len(ct.advancedFilters))
	for _, adv := range ct.advancedFilters {
		if adv.relation != nil {
			target := p.resourceOf(adv.relation.target.Type)
			allowed := false
			if target != nil {
				var err error
				allowed, err = target.canViewAny(ctx, user)
				if err != nil {
					return schema.SavedViewState{}, err
				}
			}
			if !allowed {
				continue
			}
		}
		allowedAdv[adv.schema.Name] = true
	}

	var rules *schema.FilterQuery
	if stored.Rules != nil {
		var kept []schema.FilterRule
		for _, r := range stored.Rules.Rules {
			if allowedAdv[r.Field] {
				kept = append(kept, r)
				if len(kept) >= maxRulesCount {
					break
				}
			}
		}
		if len(kept) > 0 {
			matchMode := stored.Rules.Match
			if matchMode != schema.FilterMatchAll && matchMode != schema.FilterMatchAny {
				matchMode = schema.FilterMatchAll
			}
			rules = &schema.FilterQuery{
				Match: matchMode,
				Rules: kept,
			}
		}
	}

	var sort string
	var dir schema.SortDirection
	if stored.Sort != "" {
		var matched *compiledColumn
		for i := range ct.columns {
			col := &ct.columns[i]
			if col.sortable && (col.name == stored.Sort || (col.relation != nil && col.source.Name == stored.Sort)) {
				matched = col
				break
			}
		}
		if matched != nil {
			sortAllowed := true
			if matched.relation != nil {
				target := p.resourceOf(matched.relation.target.Type)
				sortAllowed = false
				if target != nil {
					var err error
					sortAllowed, err = target.canViewAny(ctx, user)
					if err != nil {
						return schema.SavedViewState{}, err
					}
				}
			}
			if sortAllowed {
				sort = matched.name
				if stored.Dir == schema.SortAsc || stored.Dir == schema.SortDesc {
					dir = stored.Dir
				}
			}
		}
	}

	declaredCols := ct.declaredColumnNames()
	declaredSet := make(map[string]bool, len(declaredCols))
	for _, name := range declaredCols {
		declaredSet[name] = true
	}
	lockedCols := ct.resolvedLockedColumns()
	lockedSet := make(map[string]bool, len(lockedCols))
	for _, name := range lockedCols {
		lockedSet[name] = true
	}

	var columnOrder []string
	seenOrder := make(map[string]bool, len(stored.ColumnOrder))
	for _, name := range stored.ColumnOrder {
		if declaredSet[name] && !seenOrder[name] {
			seenOrder[name] = true
			columnOrder = append(columnOrder, name)
			if len(columnOrder) >= tablePrefMaxColumns {
				break
			}
		}
	}

	var hiddenColumns []string
	seenHidden := make(map[string]bool, len(stored.HiddenColumns))
	for _, name := range stored.HiddenColumns {
		if declaredSet[name] && !lockedSet[name] && !seenHidden[name] {
			seenHidden[name] = true
			hiddenColumns = append(hiddenColumns, name)
			if len(hiddenColumns) >= tablePrefMaxColumns {
				break
			}
		}
	}
	if len(declaredCols) > 0 && len(hiddenColumns) >= len(declaredCols) {
		hiddenColumns = nil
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

func toSavedViewItem[U auth.Authenticatable](
	ctx context.Context,
	p *Panel[U],
	user *U,
	userID string,
	canSharePanel bool,
	ct *compiledTable,
	row storedSavedView,
) (schema.SavedViewItem, error) {
	var parsed schema.SavedViewState
	_ = json.Unmarshal([]byte(row.State), &parsed)
	state, err := sanitizeStoredSavedViewState(ctx, p, user, ct, parsed)
	if err != nil {
		return schema.SavedViewItem{}, err
	}
	canManage := (!row.IsShared && row.OwnerID == userID) || (row.IsShared && canSharePanel)
	return schema.SavedViewItem{
		ID:        strconv.FormatInt(row.ID, 10),
		Name:      row.Name,
		IsShared:  row.IsShared,
		CanManage: canManage,
		State:     state,
	}, nil
}

func listSavedViewsForUser[U auth.Authenticatable](
	ctx context.Context,
	p *Panel[U],
	user *U,
	userID string,
	resourceSlug string,
	ct *compiledTable,
) ([]schema.SavedViewItem, error) {
	canSharePanel, err := p.canShareViews(ctx, user)
	if err != nil {
		return nil, err
	}
	rows, err := model.Query[storedSavedView]().
		Where("panel_id", "=", p.id).
		Where("resource", "=", resourceSlug).
		WhereGroup(func(g *model.Builder[storedSavedView]) *model.Builder[storedSavedView] {
			return g.Where("is_shared", "=", true).OrWhereGroup(func(sg *model.Builder[storedSavedView]) *model.Builder[storedSavedView] {
				return sg.Where("is_shared", "=", false).Where("owner_id", "=", userID)
			})
		}).
		OrderByDirection("is_shared", db.Desc).
		OrderByDirection("position", db.Asc).
		OrderByDirection("id", db.Asc).
		Get(ctx)
	if err != nil {
		return nil, err
	}
	items := make([]schema.SavedViewItem, 0, len(rows))
	for _, row := range rows {
		item, err := toSavedViewItem(ctx, p, user, userID, canSharePanel, ct, row)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, nil
}

func findSavedViewInResource(ctx context.Context, panelID, resourceSlug string, id int64) (*storedSavedView, error) {
	rows, err := model.Query[storedSavedView]().
		Where("panel_id", "=", panelID).
		Where("resource", "=", resourceSlug).
		Where("id", "=", id).
		Limit(1).
		Get(ctx)
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	return &rows[0], nil
}

func countSavedViewsForOwner(ctx context.Context, panelID, resourceSlug, ownerID string) (int, error) {
	return model.Query[storedSavedView]().
		Where("panel_id", "=", panelID).
		Where("resource", "=", resourceSlug).
		Where("owner_id", "=", ownerID).
		Count(ctx)
}

func countSharedSavedViews(ctx context.Context, panelID, resourceSlug string) (int, error) {
	return model.Query[storedSavedView]().
		Where("panel_id", "=", panelID).
		Where("resource", "=", resourceSlug).
		Where("is_shared", "=", true).
		Count(ctx)
}

func nextSavedViewPosition(ctx context.Context, panelID, resourceSlug, ownerID string, isShared bool) (int, error) {
	q := model.Query[storedSavedView]().
		Where("panel_id", "=", panelID).
		Where("resource", "=", resourceSlug).
		Where("is_shared", "=", isShared)
	if !isShared {
		q = q.Where("owner_id", "=", ownerID)
	}
	rows, err := q.OrderByDirection("position", db.Desc).Limit(1).Get(ctx)
	if err != nil {
		return 0, err
	}
	if len(rows) == 0 {
		return 0, nil
	}
	return rows[0].Position + 1, nil
}

func insertSavedView(
	ctx context.Context,
	panelID, resourceSlug, ownerID, name string,
	isShared bool,
	state schema.SavedViewState,
) (storedSavedView, error) {
	stateBytes, err := json.Marshal(state)
	if err != nil {
		return storedSavedView{}, err
	}
	pos, err := nextSavedViewPosition(ctx, panelID, resourceSlug, ownerID, isShared)
	if err != nil {
		return storedSavedView{}, err
	}
	now := time.Now().UTC()
	rec := storedSavedView{
		PanelID:   panelID,
		Resource:  resourceSlug,
		OwnerID:   ownerID,
		Name:      name,
		IsShared:  isShared,
		State:     string(stateBytes),
		Position:  pos,
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := model.Create(ctx, &rec); err != nil {
		return storedSavedView{}, err
	}
	return rec, nil
}

func updateSavedView(
	ctx context.Context,
	id int64,
	name string,
	isShared bool,
	stateJSON string,
	position int,
) (storedSavedView, error) {
	now := time.Now().UTC()
	_, err := model.Query[storedSavedView]().
		Where("id", "=", id).
		Update(ctx, db.Values{
			"name":       name,
			"is_shared":  isShared,
			"state":      stateJSON,
			"position":   position,
			"updated_at": now,
		})
	if err != nil {
		return storedSavedView{}, err
	}
	rows, err := model.Query[storedSavedView]().Where("id", "=", id).Limit(1).Get(ctx)
	if err != nil {
		return storedSavedView{}, err
	}
	if len(rows) == 0 {
		return storedSavedView{}, errNotFound
	}
	return rows[0], nil
}

func deleteSavedView(ctx context.Context, id int64) error {
	_, err := model.Query[storedSavedView]().Where("id", "=", id).Delete(ctx)
	return err
}
