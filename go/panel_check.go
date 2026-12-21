package tinoleaf

import (
	"fmt"
	"reflect"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/tinovn/tinoleaf/go/internal/commands"
	"github.com/tinovn/tinoleaf/go/schema"
)

var reservedActionNames = []string{
	"bulk_delete",
	"edit",
	"delete",
	"view",
	"restore",
	"force_delete",
	"bulk_restore",
	"bulk_force_delete",
}

// check compiles the panel's resources and checks what types cannot, once, when the app boots: Access is
// set, the path and slugs are valid and unique, each model has one resource, every relationship points to a
// model with a resource in this panel, page sizes and form columns are allowed, relationship columns are
// neither sortable nor searchable and searchable columns have plain names. A mistake stops the app
// with a message saying how to fix it, instead of failing on a request later.
func (p *Panel[U]) check() ([]resourceRuntime[U], error) {
	resources, _, _, err := p.checkPanel()
	return resources, err
}

func (p *Panel[U]) checkPanel() ([]resourceRuntime[U], []compiledCluster, map[string]int, error) {
	fail := func(format string, args ...any) ([]resourceRuntime[U], []compiledCluster, map[string]int, error) {
		return nil, nil, nil, fmt.Errorf("Tinoleaf panel `%s`: %s", p.id, fmt.Sprintf(format, args...))
	}
	if p.access == nil {
		return fail("no Access(..). Add .Access(policies.ViewAdminPanel): it decides who may use the panel.")
	}
	if !validSlug(p.id) {
		return fail("the id must use lowercase letters, digits and `-`, such as `admin`.")
	}
	if !validPath(p.path) {
		return fail("path `%s` must look like `/admin` (lowercase letters, digits, `-`, `_`).", p.path)
	}
	if p.path == "/vendor" || strings.HasPrefix(p.path, "/vendor/") {
		return fail("path `%s` is under `/vendor`, where the app serves Tinoleaf's assets; pick another path.", p.path)
	}
	if p.brandColor != "" && !validColor(p.brandColor) {
		return fail("brand colour `%s` must be `#` and six hex digits, such as `#1a40a0`.", p.brandColor)
	}
	if p.chromeColor != "" && !validColor(p.chromeColor) {
		return fail("chrome colour `%s` must be `#` and six hex digits, such as `#0f2a6e`.", p.chromeColor)
	}
	if p.loginScene && p.loginHeroSet {
		return fail("cannot combine LoginHero(..) with LoginScene(); choose one of them.")
	}
	if p.loginHeroSet {
		if p.loginHero == nil {
			return fail("LoginHero(..) requires non-nil NewLoginHero(imageURL).")
		}
		if !isSafeRelativeURL(p.loginHero.imageURL) {
			return fail("LoginHero image_url `%s` must start with `/` (not `//`), contain no `\\`, whitespace or control characters, and be at most 2048 characters.", p.loginHero.imageURL)
		}
		if p.loginHero.labelSet && (strings.TrimSpace(p.loginHero.label) == "" || utf8.RuneCountInString(p.loginHero.label) > 40) {
			return fail("LoginHero label must be 1 to 40 characters.")
		}
		if p.loginHero.titleSet && (strings.TrimSpace(p.loginHero.title) == "" || utf8.RuneCountInString(p.loginHero.title) > 120) {
			return fail("LoginHero title must be 1 to 120 characters.")
		}
		if p.loginHero.textSet && (strings.TrimSpace(p.loginHero.text) == "" || utf8.RuneCountInString(p.loginHero.text) > 240) {
			return fail("LoginHero text must be 1 to 240 characters.")
		}
	}
	if p.assetPrefix != "" && !validAssetPrefix(p.assetPrefix) {
		return fail("asset prefix `%s` must start with `/`, not end with `/`, and contain no `?`, `#`, `\"`, `\\`, `//` or whitespace.", p.assetPrefix)
	}
	if p.globalSearchPlaceholderSet && strings.TrimSpace(p.globalSearchPlaceholderText()) == "" {
		return fail("GlobalSearchPlaceholder cannot be empty. Pass a non-empty string or omit .GlobalSearchPlaceholder(..) to use the default placeholder.")
	}
	if p.notificationsPollSeconds != 0 {
		if !p.databaseNotifications {
			return fail("NotificationsPollSeconds without DatabaseNotifications(); add `.DatabaseNotifications()`.")
		}
		if p.notificationsPollSeconds < 30 || p.notificationsPollSeconds > 300 {
			return fail("NotificationsPollSeconds(%d) must be 30 to 300.", p.notificationsPollSeconds)
		}
	}
	if p.environmentLabel != "" && (strings.TrimSpace(p.environmentLabel) == "" || utf8.RuneCountInString(p.environmentLabel) > 40) {
		return fail("EnvironmentLabel must be 1 to 40 characters.")
	}
	if p.contextPickerSet {
		if p.contextPicker == nil {
			return fail("ContextPicker(..) requires non-nil NewContextPicker(label, endpoint).")
		}
		if strings.TrimSpace(p.contextPicker.label) == "" || utf8.RuneCountInString(p.contextPicker.label) > 40 {
			return fail("ContextPicker label must be 1 to 40 characters.")
		}
		if !isSafeRelativeURL(p.contextPicker.endpoint) {
			return fail("ContextPicker endpoint `%s` must start with `/` (not `//`), contain no `\\`, whitespace or control characters, and be at most 2048 characters.", p.contextPicker.endpoint)
		}
	}
	if p.profile != nil {
		if p.profile.passwordMinLength < 8 || p.profile.passwordMinLength > 128 {
			return fail("PasswordMinLength(%d) must be 8 to 128.", p.profile.passwordMinLength)
		}
		if issuer := p.profile.twoFactorIssuer; issuer != "" && (strings.TrimSpace(issuer) == "" || utf8.RuneCountInString(issuer) > 60 || strings.Contains(issuer, ":")) {
			return fail("TwoFactor(issuer) needs 1 to 60 characters without `:`.")
		}
	}
	if len(p.demoLogins) > 5 {
		return fail("%d demo logins; at most 5.", len(p.demoLogins))
	}
	for _, login := range p.demoLogins {
		if strings.TrimSpace(login.Label) == "" || utf8.RuneCountInString(login.Label) > 60 {
			return fail("each demo login needs a label of 1 to 60 characters.")
		}
		if strings.TrimSpace(login.Email) == "" || login.Password == "" {
			return fail("demo login `%s` needs an email and a password.", login.Label)
		}
	}
	if _, err := time.LoadLocation(p.timezone); err != nil {
		return fail("time zone `%s` is not an IANA name such as Asia/Ho_Chi_Minh.", p.timezone)
	}
	if p.locale != Vi && p.locale != En {
		return fail("locale `%s` must be tinoleaf.Vi or tinoleaf.En.", p.locale)
	}
	slugs := map[string]bool{}
	slugModels := map[string]reflect.Type{}
	models := map[reflect.Type]bool{}
	for _, r := range p.resources() {
		slug := r.slug()
		if !validSlug(slug) {
			return fail("slug `%s` must use lowercase letters, digits and `-`.", slug)
		}
		if slugs[slug] {
			return fail("two resources use the slug `%s`.", slug)
		}
		slugs[slug] = true
		if slug == "profile" && p.profile != nil {
			return fail("the slug `profile` is the profile page's; give the resource another slug.")
		}
		slugModels[slug] = r.modelType()
		// Related titles and choices are found by model, so a model has one resource in a panel.
		if models[r.modelType()] {
			return fail("two resources use the model `%s`; a model has one resource in a panel.", r.modelType())
		}
		models[r.modelType()] = true
	}
	clusters, resourceCluster, err := p.checkClusters(slugs)
	if err != nil {
		return fail("%v", err)
	}
	var out []resourceRuntime[U]
	for _, r := range p.resources() {
		rt, err := r.compile(p)
		if err != nil {
			return fail("%v", err)
		}
		m := rt.meta()
		if len(m.table.columns) == 0 {
			return fail("`%s` table has no column. Add at least one: NewTable().Column(tinoleaf.NewTextColumn(&p.Name)).", m.slug)
		}
		if m.form != nil {
			if err := checkForm(m.slug, m.form, m.userType, true); err != nil {
				return fail("%v", err)
			}
		}
		if t := m.table.schema.PerPage; t != 0 && !slices.Contains([]int{10, 25, 50, 100}, t) {
			return fail("`%s` table: PerPage(%d) must be 10, 25, 50 or 100.", m.slug, t)
		}
		if m.infolist != nil {
			if cols := m.infolist.schema.Columns; cols != 0 && (cols < 1 || cols > 3) {
				return fail("`%s` infolist: Columns(%d) must be 1, 2 or 3.", m.slug, cols)
			}
			for i, s := range m.infolist.schema.Sections {
				if len(s.Entries) == 0 {
					return fail("`%s` infolist: section %d (%q) has no entry.", m.slug, i+1, s.Title)
				}
				if s.Columns != 0 && (s.Columns < 1 || s.Columns > 3) {
					return fail("`%s` infolist: section %d (%q) Columns(%d) must be 1, 2 or 3.", m.slug, i+1, s.Title, s.Columns)
				}
			}
			if err := checkEntryURLs(m.slug, m.infolist.entries, m.model.Type); err != nil {
				return fail("%v", err)
			}
		}
		if slices.Contains(m.table.schema.Actions, schema.RowAction{Type: schema.RowActionView}) &&
			(m.infolist == nil || len(m.infolist.entries) == 0) {
			return fail("`%s` table uses ViewAction, but the resource has no Infolist. Set Infolist: func(p *M) *tinoleaf.Infolist with at least one entry.", m.slug)
		}
		if m.softDelete == nil {
			for _, check := range []struct {
				present bool
				name    string
			}{
				{slices.Contains(m.table.schema.Actions, schema.RowAction{Type: schema.RowActionRestore}), "RestoreAction"},
				{slices.Contains(m.table.schema.Actions, schema.RowAction{Type: schema.RowActionForceDelete}), "ForceDeleteAction"},
				{slices.Contains(m.table.schema.BulkActions, schema.BulkAction{Type: schema.BulkActionRestore}), "BulkRestoreAction"},
				{slices.Contains(m.table.schema.BulkActions, schema.BulkAction{Type: schema.BulkActionForceDelete}), "BulkForceDeleteAction"},
			} {
				if check.present {
					return fail("`%s` table uses %s, but the resource has no SoftDelete field. Set SoftDelete: func(p *M) **time.Time { return &p.DeletedAt }.", m.slug, check.name)
				}
			}
		}
		if err := checkColumnLimits(m.slug, m.table.columns); err != nil {
			return fail("%v", err)
		}
		if err := checkColumnURLs(m.slug, m.table.columns, m.model.Type); err != nil {
			return fail("%v", err)
		}
		if err := checkFilterDefaults(m.slug, m.table.filters); err != nil {
			return fail("%v", err)
		}
		if err := checkTableReorder(m.slug, m.table, m.model.Type, m.userType); err != nil {
			return fail("%v", err)
		}
		if err := checkTableEmptyAction(m.slug, m.table); err != nil {
			return fail("%v", err)
		}
		var relations []*compiledRelation
		for _, c := range m.table.columns {
			if c.searchable && !plainIdentifier(c.source.Name) {
				return fail("`%s` table: the searchable column `%s` must have a plain name (letters, digits, `_`).", m.slug, c.source.Name)
			}
			if err := checkRelationColumn(m.slug, c); err != nil {
				return fail("%v", err)
			}
			relations = append(relations, c.relation)
		}
		for _, f := range m.table.filters {
			relations = append(relations, f.relation)
		}
		if m.form != nil {
			for _, f := range m.form.fields {
				relations = append(relations, f.relation)
			}
		}
		if m.infolist != nil {
			for _, e := range m.infolist.entries {
				relations = append(relations, e.relation)
			}
		}
		for _, rel := range relations {
			if rel != nil && !models[rel.target.Type] {
				return fail("`%s` uses a relationship to `%s`, but the panel has no resource for `%s`. Add one with .Resource(..): its Query and policies decide which records the relationship may show.",
					m.slug, rel.target.Type, rel.target.Type)
			}
		}
		if err := checkGlobalSearchColumns(m.slug, m.globalSearchColumnNames()); err != nil {
			return fail("%v", err)
		}
		if err := checkResourceActions(m, models); err != nil {
			return fail("%v", err)
		}
		if err := checkRelationManagers(m, slugModels, models); err != nil {
			return fail("%v", err)
		}
		if err := checkResourceCSV(m); err != nil {
			return fail("%v", err)
		}
		if err := checkFileFields(m); err != nil {
			return fail("%v", err)
		}
		out = append(out, rt)
	}
	if err := p.checkWidgets(out); err != nil {
		return nil, nil, nil, err
	}
	if p.dashboardPeriod != nil {
		if err := p.dashboardPeriod.check(); err != nil {
			return fail("%v", err)
		}
	}
	return out, clusters, resourceCluster, nil
}

// checkClusters validates all menu clusters and cluster sections declared on p and builds the
// compiled cluster table plus the resource-slug -> cluster-index lookup map.
func (p *Panel[U]) checkClusters(resourceSlugs map[string]bool) ([]compiledCluster, map[string]int, error) {
	var clusters []compiledCluster
	resourceCluster := map[string]int{}
	clusterSlugs := map[string]bool{}

	var active *compiledCluster
	activeCount := 0
	closeCluster := func() error {
		if active == nil {
			return nil
		}
		if activeCount == 0 {
			return fmt.Errorf("cluster `%s` has no resource. Add at least one .Resource(..) after .Cluster(%q, ..).", active.slug, active.slug)
		}
		idx := len(clusters)
		clusters = append(clusters, *active)
		for _, sec := range active.sections {
			for _, slug := range sec.resourceSlugs {
				resourceCluster[slug] = idx
			}
		}
		active = nil
		activeCount = 0
		return nil
	}

	for _, entry := range p.nav {
		switch entry.kind {
		case navEntryGroup:
			if err := closeCluster(); err != nil {
				return nil, nil, err
			}
		case navEntryCluster:
			if err := closeCluster(); err != nil {
				return nil, nil, err
			}
			slug := entry.clusterSlug
			if strings.HasPrefix(slug, "_") {
				return nil, nil, fmt.Errorf("cluster slug `%s` is reserved (slugs starting with `_` are internal endpoints); give the cluster another slug.", slug)
			}
			if slug == "profile" || slug == "login" || slug == "logout" {
				return nil, nil, fmt.Errorf("cluster slug `%s` is a reserved panel page; give the cluster another slug.", slug)
			}
			if !validSlug(slug) {
				return nil, nil, fmt.Errorf("cluster slug `%s` must use lowercase letters, digits and `-` (1 to 64 characters, not starting with `-`).", slug)
			}
			if resourceSlugs[slug] {
				return nil, nil, fmt.Errorf("cluster slug `%s` collides with resource `%s`; give the cluster or resource a unique slug.", slug, slug)
			}
			if clusterSlugs[slug] {
				return nil, nil, fmt.Errorf("two clusters use the slug `%s`; give each cluster a unique slug.", slug)
			}
			if strings.TrimSpace(entry.label) == "" {
				return nil, nil, fmt.Errorf("cluster `%s` label cannot be empty. Pass a non-empty label to .Cluster(%q, label, icon).", slug, slug)
			}
			clusterSlugs[slug] = true
			active = &compiledCluster{
				slug:  slug,
				label: entry.label,
				icon:  entry.clusterIcon,
			}
		case navEntryClusterSection:
			if active == nil {
				return nil, nil, fmt.Errorf("ClusterSection(%q) called outside a cluster. Call .Cluster(slug, label, icon) before .ClusterSection(..).", entry.label)
			}
			if strings.TrimSpace(entry.label) == "" {
				return nil, nil, fmt.Errorf("cluster `%s` section label cannot be empty. Pass a non-empty label to .ClusterSection(label).", active.slug)
			}
			active.sections = append(active.sections, compiledClusterSection{label: entry.label})
		case navEntryResource:
			if active == nil || entry.resource == nil {
				continue
			}
			if len(active.sections) == 0 {
				active.sections = append(active.sections, compiledClusterSection{})
			}
			last := &active.sections[len(active.sections)-1]
			last.resourceSlugs = append(last.resourceSlugs, entry.resource.slug())
			activeCount++
		}
	}
	if err := closeCluster(); err != nil {
		return nil, nil, err
	}
	return clusters, resourceCluster, nil
}

func validPath(path string) bool {
	if len(path) < 2 || path[0] != '/' {
		return false
	}
	segment := 0
	for i := 1; i <= len(path); i++ {
		if i == len(path) || path[i] == '/' {
			if segment == 0 {
				return false
			}
			segment = 0
			continue
		}
		b := path[i]
		if !(b >= 'a' && b <= 'z' || b >= '0' && b <= '9' || b == '-' || b == '_') {
			return false
		}
		segment++
	}
	return true
}

func validAssetPrefix(prefix string) bool {
	if !strings.HasPrefix(prefix, "/") || strings.HasSuffix(prefix, "/") ||
		strings.Contains(prefix, "//") || strings.Contains(prefix, `\`) {
		return false
	}
	for _, r := range prefix {
		if unicode.IsSpace(r) || unicode.IsControl(r) || r == '?' || r == '#' || r == '"' {
			return false
		}
	}
	return true
}

func validColor(color string) bool {
	if len(color) != 7 || color[0] != '#' {
		return false
	}
	for _, c := range color[1:] {
		if !strings.ContainsRune("0123456789abcdefABCDEF", c) {
			return false
		}
	}
	return true
}

func validSlug(slug string) bool {
	if slug == "" || len(slug) > 64 || slug[0] == '-' {
		return false
	}
	for i := range len(slug) {
		b := slug[i]
		if !(b >= 'a' && b <= 'z' || b >= '0' && b <= '9' || b == '-') {
			return false
		}
	}
	return true
}

func plainIdentifier(name string) bool {
	if name == "" {
		return false
	}
	for i := range len(name) {
		b := name[i]
		if !(b >= 'a' && b <= 'z' || b >= 'A' && b <= 'Z' || b >= '0' && b <= '9' || b == '_') {
			return false
		}
	}
	return true
}

func checkGlobalSearchColumns(slug string, columns []string) error {
	seen := map[string]bool{}
	for _, col := range columns {
		if !plainIdentifier(col) {
			return fmt.Errorf("`%s` global search: column `%s` must have a plain identifier (letters, digits, `_`). Remove it from GlobalSearchColumns.", slug, col)
		}
		if seen[col] {
			return fmt.Errorf("`%s` global search: duplicate column `%s` in GlobalSearchColumns. List each column once.", slug, col)
		}
		seen[col] = true
		if reason := commands.ForbiddenInGlobalSearch(col); reason != commands.ReasonNone {
			return fmt.Errorf("`%s` global search: sensitive column `%s` (%s) cannot be indexed in global search. Remove it from GlobalSearchColumns.", slug, col, reason.Text(commands.En))
		}
	}
	return nil
}

func checkResourceActions(m *resourceMeta, models map[reflect.Type]bool) error {
	var all []*compiledAction
	all = append(all, m.table.customRowActions...)
	all = append(all, m.table.customBulkActions...)
	all = append(all, m.table.headerActions...)
	all = append(all, m.pageHeaderActions...)

	rowNames := map[string]schema.CustomAction{}
	pageHeaderNames := map[string]schema.CustomAction{}
	bulkNames := map[string]bool{}
	listHeaderNames := map[string]bool{}

	for _, action := range all {
		name := action.name
		where := fmt.Sprintf("`%s` %s `%s`", m.slug, action.slot.label(), name)
		if slices.Contains(reservedActionNames, name) {
			return fmt.Errorf("%s: `%s` is a reserved action name and cannot be used for a custom action.", where, name)
		}
		if !validSlug(name) {
			return fmt.Errorf("%s: action name `%s` must use lowercase letters, digits and `-`.", where, name)
		}
		if strings.TrimSpace(action.schema.Label) == "" {
			return fmt.Errorf("%s: action label cannot be empty.", where)
		}
		if action.modelType != nil && action.modelType != m.model.Type {
			return fmt.Errorf("%s: model type `%s` does not match resource model `%s`.", where, action.modelType, m.model.Type)
		}
		if action.userType != nil && action.userType != m.userType {
			return fmt.Errorf("%s: user type `%s` does not match resource user `%s`.", where, action.userType, m.userType)
		}
		if !action.hasCanRun {
			return fmt.Errorf("%s: missing CanRun(..). Every custom action must declare its authorization policy explicitly.", where)
		}
		if action.isLink() {
			if action.hasHandle {
				return fmt.Errorf("%s: link action with URL(..) cannot also set Handle(..). Remove .Handle(..) for a link action or remove .URL(..) for an executable action.", where)
			}
			if len(action.fields) > 0 {
				return fmt.Errorf("%s: link action with URL(..) cannot declare dialog Field(..). Remove .Field(..) for a link action or remove .URL(..) for an executable action.", where)
			}
			if action.schema.Confirm != nil {
				return fmt.Errorf("%s: link action with URL(..) cannot configure Confirm*(..). Remove confirmation options for a link action or remove .URL(..) for an executable action.", where)
			}
		} else {
			if action.newTab {
				return fmt.Errorf("%s: sets NewTab() without URL(..). Add .URL(..) or remove .NewTab().", where)
			}
			if !action.hasHandle {
				return fmt.Errorf("%s: missing Handle(..). Add .Handle(..) to execute the action.", where)
			}
		}
		if c := action.schema.Confirm; c != nil {
			if strings.TrimSpace(c.Title) == "" {
				return fmt.Errorf("%s: confirmation dialog title cannot be empty.", where)
			}
			if action.minReasonSet && (action.minReason < 1 || action.minReason > 500) {
				return fmt.Errorf("%s: min_reason(%d) must be between 1 and 500.", where, action.minReason)
			}
			if c.MinReason != 0 && (c.MinReason < 1 || c.MinReason > 500) {
				return fmt.Errorf("%s: min_reason(%d) must be between 1 and 500.", where, c.MinReason)
			}
		}
		fieldNames := map[string]bool{}
		for _, f := range action.fields {
			if strings.TrimSpace(f.name) == "" {
				return fmt.Errorf("%s: dialog field name cannot be empty.", where)
			}
			if fieldNames[f.name] {
				return fmt.Errorf("%s: duplicate dialog field `%s`.", where, f.name)
			}
			fieldNames[f.name] = true
			if f.span != "" && !validFieldSpan(f.span) {
				return fmt.Errorf("%s: dialog field `%s` ColumnSpan(%s) must be 1, 2, 3 or 4.", where, f.name, f.span)
			}
			if f.relation != nil && !models[f.relation.target.Type] {
				return fmt.Errorf("`%s action %s` uses a relationship to `%s`, but the panel has no resource for `%s`. Add one with .Resource(..): its Query and policies decide which records the relationship may show.",
					m.slug, name, f.relation.target.Type, f.relation.target.Type)
			}
			// A dialog has no record to join to: its values go to the action's handler.
			if f.manyToMany != "" {
				return fmt.Errorf("%s: dialog field `%s` uses NewMultiSelectRelation, which only works in the resource form, where the record is saved. A dialog's values go to the action's handler.", where, f.name)
			}
			if f.repeater != nil {
				return fmt.Errorf("%s: dialog field `%s` is a `Repeater`, which is only supported in resource and relation manager forms, not in action dialogs.", where, f.name)
			}
			if f.validate != nil {
				if err := f.validate(f.name); err != nil {
					return fmt.Errorf("%s: %v", where, err)
				}
			}
		}
		if err := checkScopeConditions(where, action.fields, nil); err != nil {
			return err
		}
		if err := checkScopeOptionsUsing(where, action.fields, m.userType, true); err != nil {
			return err
		}

		switch action.slot {
		case actionSlotRow:
			if _, exists := rowNames[name]; exists {
				return fmt.Errorf("`%s`: two row actions use the name `%s`.", m.slug, name)
			}
			if bulkNames[name] || listHeaderNames[name] {
				return fmt.Errorf("`%s`: action `%s` cannot be registered as both a row action and a bulk or header action.", m.slug, name)
			}
			if existing, exists := pageHeaderNames[name]; exists && !reflect.DeepEqual(existing, action.schema) {
				return fmt.Errorf("`%s`: row action `%s` and page header action `%s` must share the same schema.", m.slug, name, name)
			}
			rowNames[name] = action.schema
		case actionSlotPageHeader:
			if _, exists := pageHeaderNames[name]; exists {
				return fmt.Errorf("`%s`: two page header actions use the name `%s`.", m.slug, name)
			}
			if bulkNames[name] || listHeaderNames[name] {
				return fmt.Errorf("`%s`: action `%s` cannot be registered as both a page header action and a bulk or list header action.", m.slug, name)
			}
			if existing, exists := rowNames[name]; exists && !reflect.DeepEqual(existing, action.schema) {
				return fmt.Errorf("`%s`: row action `%s` and page header action `%s` must share the same schema.", m.slug, name, name)
			}
			pageHeaderNames[name] = action.schema
		case actionSlotBulk:
			if bulkNames[name] {
				return fmt.Errorf("`%s`: two bulk actions use the name `%s`.", m.slug, name)
			}
			if _, hasRow := rowNames[name]; hasRow || listHeaderNames[name] {
				return fmt.Errorf("`%s`: bulk action `%s` collides with another action of the same name.", m.slug, name)
			}
			if _, hasPage := pageHeaderNames[name]; hasPage {
				return fmt.Errorf("`%s`: bulk action `%s` collides with another action of the same name.", m.slug, name)
			}
			bulkNames[name] = true
		case actionSlotListHeader:
			if listHeaderNames[name] {
				return fmt.Errorf("`%s`: two list header actions use the name `%s`.", m.slug, name)
			}
			if _, hasRow := rowNames[name]; hasRow || bulkNames[name] {
				return fmt.Errorf("`%s`: list header action `%s` collides with another action of the same name.", m.slug, name)
			}
			if _, hasPage := pageHeaderNames[name]; hasPage {
				return fmt.Errorf("`%s`: list header action `%s` collides with another action of the same name.", m.slug, name)
			}
			listHeaderNames[name] = true
		}
	}
	return nil
}

func checkRelationManagers(m *resourceMeta, slugModels map[string]reflect.Type, models map[reflect.Type]bool) error {
	seenNames := map[string]bool{}
	for _, rel := range m.relations {
		name := rel.name
		if !validSlug(name) {
			return fmt.Errorf("`%s` relation `%s`: name must be a slug (lowercase letters, digits and `-`, 1 to 64 characters). Rename it to a valid slug such as `orders` or `product-tags`.", m.slug, name)
		}
		if seenNames[name] {
			return fmt.Errorf("`%s`: two relation managers use the name `%s`. Give each relation on `%s` a unique slug name.", m.slug, name, m.slug)
		}
		seenNames[name] = true
		if strings.TrimSpace(rel.title) == "" {
			return fmt.Errorf("`%s` relation `%s`: title cannot be empty. Pass a non-empty heading to .Title(..).", m.slug, name)
		}
		if rel.hiddenOnEdit && (m.infolist == nil || len(m.infolist.entries) == 0) {
			return fmt.Errorf("`%s` relation `%s`: HiddenOnEdit() requires a view page, but `%s` has no Infolist. Add Infolist: func(p *M) *tinoleaf.Infolist with at least one entry, or remove .HiddenOnEdit().", m.slug, name, m.slug)
		}
		if regModel, ok := slugModels[rel.childSlug]; !ok || regModel != rel.childModel {
			return fmt.Errorf("`%s` relation `%s` targets resource `%s` (model `%s`), which is not registered in this panel. Add .Resource(..) for `%s` on the panel: its Query and policies guard the related records.",
				m.slug, name, rel.childSlug, rel.childModel, rel.childSlug)
		}
		whereRel := fmt.Sprintf("%s relation `%s`", m.slug, name)
		if len(rel.table.columns) == 0 {
			return fmt.Errorf("`%s` table has no column. Add at least one column via .Table(func(p *C) *Table { return NewTable().Column(..) }).", whereRel)
		}
		if t := rel.table.schema.PerPage; t != 0 && !slices.Contains([]int{10, 25, 50, 100}, t) {
			return fmt.Errorf("`%s` table: PerPage(%d) must be 10, 25, 50 or 100.", whereRel, t)
		}
		if err := checkColumnLimits(whereRel, rel.table.columns); err != nil {
			return err
		}
		if err := checkColumnURLs(whereRel, rel.table.columns, rel.childModel); err != nil {
			return err
		}
		if err := checkFilterDefaults(whereRel, rel.table.filters); err != nil {
			return err
		}
		if err := checkTableReorder(whereRel, rel.table, rel.childModel, m.userType); err != nil {
			return err
		}
		if err := checkTableEmptyAction(whereRel, rel.table); err != nil {
			return err
		}
		if rel.hasEmptyAction {
			if rel.table.schema.EmptyState == nil {
				return fmt.Errorf("`%s` relation `%s`: EmptyAction(..) requires EmptyState(title, description) on the relation's table.", m.slug, name)
			}
			if strings.TrimSpace(rel.emptyActionLabel) == "" || utf8.RuneCountInString(rel.emptyActionLabel) > 60 {
				return fmt.Errorf("`%s` relation `%s`: EmptyAction label must be 1 to 60 characters.", m.slug, name)
			}
		}
		for _, c := range rel.table.columns {
			if c.searchable && !plainIdentifier(c.source.Name) {
				return fmt.Errorf("`%s` table: the searchable column `%s` must have a plain name (letters, digits, `_`).", whereRel, c.source.Name)
			}
			if err := checkRelationColumn(whereRel, c); err != nil {
				return err
			}
			if c.relation != nil && !models[c.relation.target.Type] {
				return fmt.Errorf("`%s` uses a relationship to `%s`, but the panel has no resource for `%s`. Add one with .Resource(..): its Query and policies decide which records the relationship may show.",
					whereRel, c.relation.target.Type, c.relation.target.Type)
			}
		}
		for _, f := range rel.table.filters {
			if f.relation != nil && !models[f.relation.target.Type] {
				return fmt.Errorf("`%s` uses a relationship to `%s`, but the panel has no resource for `%s`. Add one with .Resource(..): its Query and policies decide which records the relationship may show.",
					whereRel, f.relation.target.Type, f.relation.target.Type)
			}
		}
		if rel.form != nil {
			if err := checkForm(whereRel, rel.form, m.userType, false); err != nil {
				return err
			}
			for _, f := range rel.form.fields {
				if f.relation != nil && !models[f.relation.target.Type] {
					return fmt.Errorf("`%s` uses a relationship to `%s`, but the panel has no resource for `%s`. Add one with .Resource(..): its Query and policies decide which records the relationship may show.",
						whereRel, f.relation.target.Type, f.relation.target.Type)
				}
			}
			if rel.kind == schema.RelationKindHasMany && rel.foreignKey != nil {
				fk := rel.foreignKey.Name
				for _, f := range rel.form.fields {
					if f.name == fk || f.source.Name == fk {
						return fmt.Errorf("`%s` relation `%s`: has_many form must not include the parent foreign-key column `%s`. Remove `%s` from .Form(..): the server binds it to the parent record automatically.",
							m.slug, name, fk, fk)
					}
				}
			}
		}
	}
	return nil
}

func checkRelationColumn(whereTable string, c compiledColumn) error {
	if c.relation == nil {
		return nil
	}
	if (c.sortable || c.searchable) && !plainIdentifier(c.source.Name) {
		return fmt.Errorf("`%s` table: the relationship column `%s` foreign key `%s` must have a plain name (letters, digits, `_`).", whereTable, c.name, c.source.Name)
	}
	if (c.sortable || c.searchable) && !plainIdentifier(c.relation.title.Name) {
		return fmt.Errorf("`%s` table: the relationship column `%s` target title `%s` must have a plain name (letters, digits, `_`).", whereTable, c.name, c.relation.title.Name)
	}
	if c.searchable {
		t := c.relation.title.Type
		for t.Kind() == reflect.Pointer {
			t = t.Elem()
		}
		if t.Kind() != reflect.String {
			return fmt.Errorf("`%s` table: the searchable relationship column `%s` must target a string field (`string` or `*string`) on `%s`.", whereTable, c.name, c.relation.target.Type)
		}
	}
	return nil
}

func checkResourceCSV(m *resourceMeta) error {
	if exp := m.table.csvExport; exp != nil {
		if exp.userType != nil && exp.userType != m.userType {
			return fmt.Errorf("`%s` table: CSV export user type `%s` does not match resource user `%s`. Declare NewCSVExport[%s]().",
				m.slug, exp.userType, m.userType, m.userType)
		}
		if !exp.hasCanExport {
			return fmt.Errorf("`%s` table: CSV export is missing CanExport(..). Add .CanExport(policies.ViewAny...) to declare who may export rows.", m.slug)
		}
		if exp.spec.MaxRows < 1 || exp.spec.MaxRows > MaxCSVRows {
			return fmt.Errorf("`%s` table: CSV export MaxRows(%d) must be between 1 and %d.", m.slug, exp.spec.MaxRows, MaxCSVRows)
		}
		if exp.filenameSet && !validCSVFilename(exp.spec.Filename) {
			return fmt.Errorf("`%s` table: CSV export Filename(%q) must be a non-empty file name without path separators, `..` or control characters.",
				m.slug, exp.spec.Filename)
		}
		if len(m.table.columns) == 0 {
			return fmt.Errorf("`%s` table: CSV export needs at least one declared column. Add .Column(..) to the table.", m.slug)
		}
	}
	if imp := m.table.csvImport; imp != nil {
		if imp.modelType != nil && imp.modelType != m.model.Type {
			return fmt.Errorf("`%s` table: CSV import model type `%s` does not match resource model `%s`. Declare NewCSVImport[%s, %s]().",
				m.slug, imp.modelType, m.model.Type, m.model.Type, m.userType)
		}
		if imp.userType != nil && imp.userType != m.userType {
			return fmt.Errorf("`%s` table: CSV import user type `%s` does not match resource user `%s`. Declare NewCSVImport[%s, %s]().",
				m.slug, imp.userType, m.userType, m.model.Type, m.userType)
		}
		if !imp.hasCanImport {
			return fmt.Errorf("`%s` table: CSV import is missing CanImport(..). Add .CanImport(policies.Create...) to declare who may import rows.", m.slug)
		}
		if imp.spec.MaxRows < 1 || imp.spec.MaxRows > MaxCSVRows {
			return fmt.Errorf("`%s` table: CSV import MaxRows(%d) must be between 1 and %d.", m.slug, imp.spec.MaxRows, MaxCSVRows)
		}
		if imp.spec.MaxKB < 1 || imp.spec.MaxKB > MaxCSVImportKB {
			return fmt.Errorf("`%s` table: CSV import MaxKB(%d) must be between 1 and %d.", m.slug, imp.spec.MaxKB, MaxCSVImportKB)
		}
		if m.form == nil || !m.creates {
			return fmt.Errorf("`%s` table: CSV import requires both Resource.Form and Resource.Create (via CreateWith). Configure Form and Create on the resource.", m.slug)
		}
		if len(imp.spec.Columns) == 0 {
			return fmt.Errorf("`%s` table: CSV import has no columns. Add at least one .Column(name, label, required).", m.slug)
		}
		formFields := map[string]bool{}
		for _, f := range m.form.fields {
			formFields[f.name] = true
		}
		isUserModel := m.model.Type == m.userType
		seenNames := map[string]bool{}
		seenLabels := map[string]bool{}
		for _, col := range imp.spec.Columns {
			if !validFieldName(col.Name) {
				return fmt.Errorf("`%s` table: CSV import column `%s` must be a valid field name (letters, digits, `_`, `.`, up to 128 characters).",
					m.slug, col.Name)
			}
			if strings.TrimSpace(col.Label) == "" {
				return fmt.Errorf("`%s` table: CSV import column `%s` label cannot be empty. Pass a human-readable header label.", m.slug, col.Name)
			}
			if seenNames[col.Name] {
				return fmt.Errorf("`%s` table: duplicate CSV import column `%s`. Remove the duplicate .Column(..) call.", m.slug, col.Name)
			}
			seenNames[col.Name] = true
			normalizedLabel := strings.ToLower(strings.TrimSpace(col.Label))
			if seenLabels[normalizedLabel] {
				return fmt.Errorf("`%s` table: duplicate CSV import column label `%s`. Give each imported column a distinct label.", m.slug, col.Label)
			}
			seenLabels[normalizedLabel] = true
			if why := commands.SensitiveReason(col.Name, false, false, isUserModel); why != commands.ReasonNone {
				return fmt.Errorf("`%s` table: CSV import column `%s` is blocked because it is sensitive (%s). Remove it from NewCSVImport.",
					m.slug, col.Name, why.Text(commands.En))
			}
			if !formFields[col.Name] {
				return fmt.Errorf("`%s` table: CSV import column `%s` is not a field of the create form. Add `%s` to Resource.Form or remove it from NewCSVImport.",
					m.slug, col.Name, col.Name)
			}
		}
	}
	return nil
}

func validCSVFilename(name string) bool {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" || trimmed == "." || trimmed == ".." {
		return false
	}
	if strings.ContainsAny(name, `/\`) || strings.Contains(name, "..") {
		return false
	}
	for _, r := range name {
		if unicode.IsControl(r) {
			return false
		}
	}
	return true
}

func validFieldName(name string) bool {
	if name == "" || len(name) > 128 {
		return false
	}
	b0 := name[0]
	if !(b0 >= 'a' && b0 <= 'z' || b0 >= 'A' && b0 <= 'Z' || b0 == '_') {
		return false
	}
	for i := 1; i < len(name); i++ {
		b := name[i]
		if !(b >= 'a' && b <= 'z' || b >= 'A' && b <= 'Z' || b >= '0' && b <= '9' || b == '_' || b == '.') {
			return false
		}
	}
	return true
}

func validFieldSpan(span schema.FieldSpan) bool {
	switch span {
	case schema.FieldSpanFull, schema.FieldSpan1, schema.FieldSpan2, schema.FieldSpan3, schema.FieldSpan4:
		return true
	default:
		return false
	}
}

func checkForm(slug string, cf *compiledForm, userType reflect.Type, allowOptionsUsing bool) error {
	if (cf.hasColumns || cf.schema.Columns != 0) && (cf.schema.Columns < 1 || cf.schema.Columns > 4) {
		return fmt.Errorf("`%s` form: Columns(%d) must be 1, 2, 3 or 4.", slug, cf.schema.Columns)
	}
	if len(cf.schema.Sections) > 0 && len(cf.schema.Tabs) > 0 {
		return fmt.Errorf("`%s` form: cannot mix top-level sections/fields with Tabs(..). Put every section inside a Tab.", slug)
	}
	if len(cf.schema.Sections) == 0 && len(cf.schema.Tabs) == 0 {
		return fmt.Errorf("`%s` form has no field. Add at least one: NewForm().Field(tinoleaf.NewTextInput(&p.Name)).", slug)
	}
	for i, s := range cf.schema.Sections {
		var meta compiledSectionMeta
		if i < len(cf.sectionsMeta) {
			meta = cf.sectionsMeta[i]
		}
		if err := checkFormSection(slug, fmt.Sprintf("section %d (%q)", i+1, s.Title), s, meta); err != nil {
			return err
		}
	}
	tabIDs := map[string]bool{}
	for ti, tab := range cf.schema.Tabs {
		if !validSlug(tab.ID) {
			return fmt.Errorf("`%s` form: tab id `%s` must use lowercase letters, digits and `-`.", slug, tab.ID)
		}
		if tabIDs[tab.ID] {
			return fmt.Errorf("`%s` form: two tabs use the id `%s`.", slug, tab.ID)
		}
		tabIDs[tab.ID] = true
		if strings.TrimSpace(tab.Label) == "" {
			return fmt.Errorf("`%s` form: tab `%s` label cannot be empty.", slug, tab.ID)
		}
		if len(tab.Sections) == 0 {
			return fmt.Errorf("`%s` form: tab `%s` has no section.", slug, tab.ID)
		}
		var secMetas []compiledSectionMeta
		if ti < len(cf.tabsMeta) {
			secMetas = cf.tabsMeta[ti]
		}
		for si, s := range tab.Sections {
			var meta compiledSectionMeta
			if si < len(secMetas) {
				meta = secMetas[si]
			}
			where := fmt.Sprintf("tab `%s` section %d (%q)", tab.ID, si+1, s.Title)
			if err := checkFormSection(slug, where, s, meta); err != nil {
				return err
			}
		}
	}
	seenFields := map[string]bool{}
	for _, f := range cf.fields {
		if seenFields[f.name] {
			return fmt.Errorf("`%s` form: duplicate field `%s`.", slug, f.name)
		}
		seenFields[f.name] = true
		if f.span != "" && !validFieldSpan(f.span) {
			return fmt.Errorf("`%s` form: field `%s` ColumnSpan(%s) must be 1, 2, 3 or 4.", slug, f.name, f.span)
		}
		if f.validate != nil {
			if err := f.validate(f.name); err != nil {
				return fmt.Errorf("`%s` form: %v", slug, err)
			}
		}
		if f.repeater != nil {
			if err := checkRepeater(fmt.Sprintf("`%s` form", slug), f, 1, userType, allowOptionsUsing); err != nil {
				return err
			}
		}
	}
	where := fmt.Sprintf("`%s` form", slug)
	if err := checkScopeConditions(where, cf.fields, nil); err != nil {
		return err
	}
	return checkScopeOptionsUsing(where, cf.fields, userType, allowOptionsUsing)
}

func checkRepeater(where string, f compiledField, depth int, userType reflect.Type, allowOptionsUsing bool) error {
	rep := f.repeater
	rWhere := fmt.Sprintf("%s repeater `%s`", where, f.name)
	if depth > 2 {
		return fmt.Errorf("%s: exceeds maximum nesting depth of 2 levels; nested repeaters cannot contain another repeater.", rWhere)
	}
	if len(rep.fields) < 1 || len(rep.fields) > 30 {
		return fmt.Errorf("%s: must declare between 1 and 30 sub-fields (got %d).", rWhere, len(rep.fields))
	}
	if rep.itemKey != "" && !validFieldName(rep.itemKey) {
		return fmt.Errorf("%s: ItemKey(%q) is not a valid field name.", rWhere, rep.itemKey)
	}
	if rep.lockField != "" && !validFieldName(rep.lockField) {
		return fmt.Errorf("%s: LockField(%q) is not a valid field name.", rWhere, rep.lockField)
	}
	if rep.itemLabel != "" && !validFieldName(rep.itemLabel) {
		return fmt.Errorf("%s: ItemLabel(%q) is not a valid field name.", rWhere, rep.itemLabel)
	}
	if rep.itemKey != "" && rep.lockField != "" && rep.itemKey == rep.lockField {
		return fmt.Errorf("%s: ItemKey and LockField cannot share the same name `%s`.", rWhere, rep.itemKey)
	}
	if rep.lockField != "" && rep.itemKey == "" {
		return fmt.Errorf("%s: LockField(%q) needs ItemKey: without a key the server cannot tell a stored item from a new one, so a locked item could never be kept.", rWhere, rep.lockField)
	}
	if rep.minItems != nil && (*rep.minItems < 0 || *rep.minItems > 200) {
		return fmt.Errorf("%s: MinItems(%d) must be between 0 and 200.", rWhere, *rep.minItems)
	}
	if (rep.hasMaxItems || rep.maxItems != 0) && (rep.maxItems < 1 || rep.maxItems > 200) {
		return fmt.Errorf("%s: MaxItems(%d) must be between 1 and 200.", rWhere, rep.maxItems)
	}
	if rep.minItems != nil && rep.hasMaxItems && *rep.minItems > rep.maxItems {
		return fmt.Errorf("%s: MinItems(%d) cannot exceed MaxItems(%d).", rWhere, *rep.minItems, rep.maxItems)
	}
	if (rep.hasColumns || rep.columns != 0) && (rep.columns < 1 || rep.columns > 4) {
		return fmt.Errorf("%s: Columns(%d) must be 1, 2, 3 or 4.", rWhere, rep.columns)
	}
	cols := rep.columns
	if cols == 0 {
		cols = 1
	}

	subByName := make(map[string]*compiledField, len(rep.fields))
	for i := range rep.fields {
		sf := &rep.fields[i]
		if !validFieldName(sf.name) {
			return fmt.Errorf("%s: sub-field `%s` is not a valid field name.", rWhere, sf.name)
		}
		if _, dup := subByName[sf.name]; dup {
			return fmt.Errorf("%s: duplicate sub-field `%s`.", rWhere, sf.name)
		}
		if rep.itemKey != "" && sf.name == rep.itemKey {
			return fmt.Errorf("%s: sub-field `%s` collides with ItemKey `%s`.", rWhere, sf.name, rep.itemKey)
		}
		if rep.lockField != "" && sf.name == rep.lockField {
			return fmt.Errorf("%s: sub-field `%s` collides with LockField `%s`.", rWhere, sf.name, rep.lockField)
		}
		if sf.upload != nil {
			return fmt.Errorf("%s: sub-field `%s` is a `FileUpload`, which cannot be used inside a Repeater.", rWhere, sf.name)
		}
		if sf.jsonField {
			return fmt.Errorf("%s: sub-field `%s` is a `JSONInput`, which cannot be used inside a Repeater.", rWhere, sf.name)
		}
		if sf.relation != nil || sf.manyToMany != "" {
			return fmt.Errorf("%s: sub-field `%s` uses a relationship, which cannot be used inside a Repeater; use static options instead.", rWhere, sf.name)
		}
		if sf.span != "" {
			if !validFieldSpan(sf.span) {
				return fmt.Errorf("%s: sub-field `%s` ColumnSpan(%s) must be 1, 2, 3 or 4.", rWhere, sf.name, sf.span)
			}
			if sf.span != schema.FieldSpanFull {
				n, err := strconv.Atoi(string(sf.span))
				if err != nil || n > cols {
					return fmt.Errorf("%s: sub-field `%s` ColumnSpan(%s) exceeds repeater Columns(%d).", rWhere, sf.name, sf.span, cols)
				}
			}
		}
		if sf.validate != nil {
			if err := sf.validate(sf.name); err != nil {
				return fmt.Errorf("%s: %v", rWhere, err)
			}
		}
		subByName[sf.name] = sf
		if sf.repeater != nil {
			if err := checkRepeater(rWhere, *sf, depth+1, userType, allowOptionsUsing); err != nil {
				return err
			}
		}
	}

	if rep.itemLabel != "" {
		target, ok := subByName[rep.itemLabel]
		if !ok {
			return fmt.Errorf("%s: ItemLabel(%q) must name a declared sub-field of this Repeater.", rWhere, rep.itemLabel)
		}
		if target.repeater != nil {
			return fmt.Errorf("%s: ItemLabel(%q) cannot name a nested Repeater sub-field.", rWhere, rep.itemLabel)
		}
	}

	var extraTargets map[string]expectedCondType
	if rep.itemKey != "" || rep.lockField != "" {
		extraTargets = make(map[string]expectedCondType, 2)
		if rep.itemKey != "" {
			extraTargets[rep.itemKey] = condTypeString
		}
		if rep.lockField != "" {
			extraTargets[rep.lockField] = condTypeBool
		}
	}
	if err := checkScopeConditions(rWhere, rep.fields, extraTargets); err != nil {
		return err
	}
	return checkScopeOptionsUsing(rWhere, rep.fields, userType, allowOptionsUsing)
}

func checkScopeOptionsUsing(where string, fields []compiledField, userType reflect.Type, allowOptionsUsing bool) error {
	byName := make(map[string]bool, len(fields))
	for _, f := range fields {
		byName[f.name] = true
	}
	for _, f := range fields {
		if f.optionsUsing != nil {
			if !allowOptionsUsing {
				return fmt.Errorf("%s: field `%s` uses OptionsUsing(..), which is not supported in a RelationManager form; move it to the resource's own form or use static options.", where, f.name)
			}
			if userType != nil && f.optionsUsing.userType != userType {
				return fmt.Errorf("%s: field `%s` OptionsUsing user type `%s` does not match panel user `%s`.", where, f.name, f.optionsUsing.userType, userType)
			}
		}
		if len(f.dependsOn) == 0 {
			continue
		}
		if f.optionsUsing == nil {
			return fmt.Errorf("%s: field `%s` sets DependsOn(..) without OptionsUsing(..); add .OptionsUsing(..) or remove .DependsOn(..).", where, f.name)
		}
		if len(f.dependsOn) > 10 {
			return fmt.Errorf("%s: field `%s` DependsOn(..) may list at most 10 fields (got %d).", where, f.name, len(f.dependsOn))
		}
		seen := make(map[string]bool, len(f.dependsOn))
		for _, dep := range f.dependsOn {
			if !validFieldName(dep) {
				return fmt.Errorf("%s: field `%s` DependsOn(%q) is not a valid field name.", where, f.name, dep)
			}
			if dep == f.name {
				return fmt.Errorf("%s: field `%s` DependsOn(..) cannot reference itself; name another field in the same scope.", where, f.name)
			}
			if seen[dep] {
				return fmt.Errorf("%s: field `%s` DependsOn(..) lists `%s` more than once; list each dependency once.", where, f.name, dep)
			}
			seen[dep] = true
			if !byName[dep] {
				return fmt.Errorf("%s: field `%s` DependsOn(%q) must name a declared field in the same scope.", where, f.name, dep)
			}
		}
	}
	return nil
}

func checkColumnLimits(where string, cols []compiledColumn) error {
	for _, c := range cols {
		if c.hasLimit && (c.limit < 1 || c.limit > 500) {
			return fmt.Errorf("`%s` table: column `%s` Limit(%d) must be between 1 and 500.", where, c.name, c.limit)
		}
	}
	return nil
}

func checkColumnURLs(where string, cols []compiledColumn, modelType reflect.Type) error {
	for _, c := range cols {
		if c.download && c.url == nil {
			return fmt.Errorf("`%s` table: column `%s` sets Download() without URL(..); add .URL(..) or remove .Download().", where, c.name)
		}
		if c.url != nil && modelType != nil && c.url.modelType != modelType {
			return fmt.Errorf("`%s` table: column `%s` URL(..) model type `%s` does not match table model `%s`.", where, c.name, c.url.modelType, modelType)
		}
	}
	return nil
}

func checkEntryURLs(where string, entries []compiledEntry, modelType reflect.Type) error {
	for _, e := range entries {
		if e.download && e.url == nil {
			return fmt.Errorf("`%s` infolist: entry `%s` sets Download() without URL(..); add .URL(..) or remove .Download().", where, e.name)
		}
		if e.url != nil && modelType != nil && e.url.modelType != modelType {
			return fmt.Errorf("`%s` infolist: entry `%s` URL(..) model type `%s` does not match resource model `%s`.", where, e.name, e.url.modelType, modelType)
		}
	}
	return nil
}

func checkFilterDefaults(where string, filters []compiledFilter) error {
	for _, f := range filters {
		if f.hasDefault && len(f.choices) > 0 && !slices.Contains(f.choices, f.defaultVal) {
			return fmt.Errorf("`%s` table: filter `%s` Default(%q) is not among its static options; pick one of the declared options.", where, f.name, f.defaultVal)
		}
	}
	return nil
}

func checkTableReorder(where string, tbl *compiledTable, modelType, userType reflect.Type) error {
	if tbl.beforeReorder == nil {
		return nil
	}
	if tbl.reorder == nil {
		return fmt.Errorf("`%s` table: BeforeReorder requires Reorderable(&m.Position) to be set on the same table.", where)
	}
	if tbl.beforeReorder.modelType != modelType {
		return fmt.Errorf("`%s` table: BeforeReorder model type `%s` does not match table model `%s`.", where, tbl.beforeReorder.modelType, modelType)
	}
	if tbl.beforeReorder.userType != userType {
		return fmt.Errorf("`%s` table: BeforeReorder user type `%s` does not match panel user `%s`.", where, tbl.beforeReorder.userType, userType)
	}
	return nil
}

func checkTableEmptyAction(where string, tbl *compiledTable) error {
	if tbl.emptyAction == nil {
		return nil
	}
	if tbl.schema.EmptyState == nil {
		return fmt.Errorf("`%s` table: EmptyAction(..) requires EmptyState(title, description) on the same table.", where)
	}
	if strings.TrimSpace(tbl.emptyAction.Label) == "" || utf8.RuneCountInString(tbl.emptyAction.Label) > 60 {
		return fmt.Errorf("`%s` table: EmptyAction label must be 1 to 60 characters.", where)
	}
	if !isSafeRelativeURL(tbl.emptyAction.URL) {
		return fmt.Errorf("`%s` table: EmptyAction URL %q must be a safe relative URL starting with `/` (not `//`, no `\\`, whitespace or control characters, at most %d characters).", where, tbl.emptyAction.URL, maxLinkURLLen)
	}
	return nil
}

func checkFormSection(slug, where string, s schema.Section, meta compiledSectionMeta) error {
	if (meta.hasColumns || s.Columns != 0) && (s.Columns < 1 || s.Columns > 4) {
		return fmt.Errorf("`%s` form: %s Columns(%d) must be 1, 2, 3 or 4.", slug, where, s.Columns)
	}
	if len(s.Fields) == 0 && len(s.Items) == 0 {
		return fmt.Errorf("`%s` form: %s has no field.", slug, where)
	}
	fsIdx := 0
	for _, item := range s.Items {
		fs, ok := item.(schema.Fieldset)
		if !ok {
			continue
		}
		fsHasCols := fsIdx < len(meta.fieldsetHasColumns) && meta.fieldsetHasColumns[fsIdx]
		fsIdx++
		if strings.TrimSpace(fs.Title) == "" {
			return fmt.Errorf("`%s` form: %s fieldset %d title cannot be empty.", slug, where, fsIdx)
		}
		if (fsHasCols || fs.Columns != 0) && (fs.Columns < 1 || fs.Columns > 4) {
			return fmt.Errorf("`%s` form: %s fieldset `%s` Columns(%d) must be 1, 2, 3 or 4.", slug, where, fs.Title, fs.Columns)
		}
		if len(fs.Fields) == 0 {
			return fmt.Errorf("`%s` form: %s fieldset `%s` has no field.", slug, where, fs.Title)
		}
	}
	return nil
}

// checkFileFields keeps files on the resource's own form: an image column or entry shows a NewFileUpload
// field of that form, and neither a relation manager form nor an action dialog takes files.
func checkFileFields(m *resourceMeta) error {
	hasUpload := func(name string) bool {
		return m.form != nil && slices.ContainsFunc(m.form.fields, func(f compiledField) bool { return f.name == name && f.upload != nil })
	}
	source := func(what, name string) error {
		if hasUpload(name) {
			return nil
		}
		return fmt.Errorf("`%s` %s `%s` shows the files of a `NewFileUpload` field, but the form has no `NewFileUpload` field `%s`; add `tinoleaf.NewFileUpload(..)` for that column to the form.", m.slug, what, name, name)
	}
	for _, c := range m.table.columns {
		if _, ok := c.node.(schema.ImageColumn); ok {
			if err := source("table column", c.name); err != nil {
				return err
			}
		}
	}
	if m.infolist != nil {
		for _, e := range m.infolist.entries {
			if _, ok := e.node.(schema.ImageEntry); ok {
				if err := source("infolist entry", e.name); err != nil {
					return err
				}
			}
		}
	}
	for _, rel := range m.relations {
		if rel.form == nil {
			continue
		}
		for _, f := range rel.form.fields {
			if f.upload != nil {
				return fmt.Errorf("`%s` relation `%s`: field `%s` is a `NewFileUpload`, which a relation manager form does not take; edit the files on the record's own form.", m.slug, rel.name, f.name)
			}
		}
	}
	var actions []*compiledAction
	actions = append(actions, m.table.customRowActions...)
	actions = append(actions, m.table.customBulkActions...)
	actions = append(actions, m.table.headerActions...)
	actions = append(actions, m.pageHeaderActions...)
	for _, action := range actions {
		for _, f := range action.fields {
			if f.upload != nil {
				return fmt.Errorf("`%s` action `%s`: dialog field `%s` is a `NewFileUpload`, which an action dialog does not take.", m.slug, action.name, f.name)
			}
		}
	}
	return nil
}
