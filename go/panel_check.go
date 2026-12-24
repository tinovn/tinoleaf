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

	"go.laravel.com/auth"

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

type compiledPanel[U auth.Authenticatable] struct {
	resources         []resourceRuntime[U]
	customPages       []*compiledCustomPage[U]
	clusters          []compiledCluster
	resourceCluster   map[string]int
	customPageCluster map[string]int
}

// check compiles the panel's resources and custom pages and checks what types cannot, once, when the app boots:
// Access is set, the path and slugs are valid and unique, each model has one resource, every relationship
// points to a model with a resource in this panel, page sizes and form columns are allowed, relationship
// columns are neither sortable nor searchable and searchable columns have plain names. A mistake stops
// the app with a message saying how to fix it, instead of failing on a request later.
func (p *Panel[U]) check() ([]resourceRuntime[U], error) {
	cp, err := p.checkPanel()
	return cp.resources, err
}

func (p *Panel[U]) checkPanel() (compiledPanel[U], error) {
	fail := func(format string, args ...any) (compiledPanel[U], error) {
		return compiledPanel[U]{}, fmt.Errorf("Tinoleaf panel `%s`: %s", p.id, fmt.Sprintf(format, args...))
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
	if p.appearanceSet {
		if p.appearance == nil {
			return fail("Appearance(..) requires non-nil NewAppearance().")
		}
		if p.appearance.palette != "" {
			switch p.appearance.palette {
			case PaletteLeaf, PaletteOcean, PaletteIndigo, PaletteViolet, PaletteLotus, PaletteAmber, PaletteTeal, PaletteSlate:
			default:
				return fail("appearance palette `%s` is not supported.", p.appearance.palette)
			}
			if p.brandColor != "" || p.chromeColor != "" {
				return fail("cannot combine appearance palette with brand_color or chrome_color; remove one of them.")
			}
		}
		if p.appearance.font != "" {
			switch p.appearance.font {
			case FontInter, FontNunito, FontPlex, FontSource, FontSystem:
			default:
				return fail("appearance font `%s` is not supported.", p.appearance.font)
			}
		}
		if p.appearance.corners != "" {
			switch p.appearance.corners {
			case CornersRound, CornersSoft:
			default:
				return fail("appearance corners `%s` is not supported.", p.appearance.corners)
			}
		}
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
	if p.emptyEntryText != "" && (strings.TrimSpace(p.emptyEntryText) == "" || utf8.RuneCountInString(p.emptyEntryText) > 40) {
		return fail("EmptyEntryText must be 1 to 40 characters.")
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
	if reset := p.passwordReset; reset != nil {
		if reset.ttlMinutes < 15 || reset.ttlMinutes > 120 {
			return fail("PasswordReset TTLMinutes(%d) must be 15 to 120.", reset.ttlMinutes)
		}
		minLength := reset.minLength(p.profile)
		if minLength < 8 || minLength > 128 {
			return fail("PasswordReset MinPasswordLength(%d) must be 8 to 128.", minLength)
		}
		if p.profile != nil && minLength < p.profile.passwordMinLength {
			return fail("PasswordReset MinPasswordLength(%d) is below the profile's PasswordMinLength(%d); a reset must not allow a weaker password than the profile page.", minLength, p.profile.passwordMinLength)
		}
		if reset.baseURL != "" && !validBaseURL(reset.baseURL) {
			return fail("PasswordReset BaseURL `%s` must be an absolute http(s) URL without query or fragment.", reset.baseURL)
		}
		var slugs []string
		for _, r := range p.resources() {
			slugs = append(slugs, r.slug())
		}
		for _, cp := range p.declaredCustomPages() {
			if cp != nil {
				slugs = append(slugs, cp.slug)
			}
		}
		for _, entry := range p.nav {
			if entry.kind == navEntryCluster {
				slugs = append(slugs, entry.clusterSlug)
			}
		}
		for _, slug := range slugs {
			if slug == "forgot-password" || slug == "reset-password" {
				return fail("the slug `%s` is the password reset page's; give the page another slug.", slug)
			}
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
	customPageSlugs := map[string]bool{}
	for _, cp := range p.declaredCustomPages() {
		if cp == nil {
			return fail("nil CustomPage passed to .CustomPage(..); pass NewCustomPage(slug, title).")
		}
		slug := cp.slug
		if strings.HasPrefix(slug, "_") {
			return fail("custom page slug `%s` is reserved (slugs starting with `_` are internal endpoints); give the page another slug.", slug)
		}
		if slug == "profile" || slug == "login" || slug == "logout" {
			return fail("custom page slug `%s` is a reserved panel page; give the page another slug.", slug)
		}
		if !validSlug(slug) {
			return fail("custom page slug `%s` must use lowercase letters, digits and `-` (1 to 64 characters, not starting with `-`).", slug)
		}
		if slugs[slug] {
			return fail("custom page slug `%s` collides with resource `%s`; give the page or resource a unique slug.", slug, slug)
		}
		if customPageSlugs[slug] {
			return fail("two custom pages use the slug `%s`; give each custom page a unique slug.", slug)
		}
		customPageSlugs[slug] = true
	}
	clusters, resourceCluster, customPageCluster, err := p.checkClusters(slugs, customPageSlugs)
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
			if err := checkForm(m.slug, m.form, m.model.Type, m.model.Key.Name, m.userType, true); err != nil {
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
		if m.table.schema.QuickView && (m.infolist == nil || len(m.infolist.entries) == 0) {
			return fail("Resource `%s` enables Table::quick_view() but declares no infolist()", m.slug)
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
		if err := checkMaskedTable(fmt.Sprintf("`%s` table", m.slug), m.table); err != nil {
			return fail("%v", err)
		}
		if err := checkColumnURLs(m.slug, m.table.columns, m.model.Type); err != nil {
			return fail("%v", err)
		}
		if err := checkSummaryColumns(fmt.Sprintf("`%s` table", m.slug), m.table.columns, m.model.Type, m.userType, m.model.Key.Name); err != nil {
			return fail("%v", err)
		}
		if err := checkEditableColumns(m); err != nil {
			return fail("%v", err)
		}
		if err := checkFilterDefaults(m.slug, m.table.filters); err != nil {
			return fail("%v", err)
		}
		if err := checkAdvancedFilters(m.slug, m.table, models, m.model.Type, m.userType); err != nil {
			return fail("%v", err)
		}
		if err := checkTableReorder(m.slug, m.table, m.model.Type, m.userType); err != nil {
			return fail("%v", err)
		}
		if err := checkTableEmptyAction(m.slug, m.table); err != nil {
			return fail("%v", err)
		}
		if err := checkTableCustomizable(fmt.Sprintf("`%s` table", m.slug), m.table); err != nil {
			return fail("%v", err)
		}
		if err := checkTableShortcuts(fmt.Sprintf("`%s` table", m.slug), m.table, m.model.Type, m.userType, p.hasSavedViews()); err != nil {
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
		if err := checkGlobalSearchVNID(m); err != nil {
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
		if err := rt.checkListKPIs(); err != nil {
			return fail("%v", err)
		}
		out = append(out, rt)
	}
	compiledPages, err := p.checkCustomPages(out, models)
	if err != nil {
		return fail("%v", err)
	}
	if err := p.checkWidgets(out, compiledPages...); err != nil {
		return compiledPanel[U]{}, err
	}
	if p.dashboardPeriod != nil {
		if err := p.dashboardPeriod.check(); err != nil {
			return fail("%v", err)
		}
	}
	return compiledPanel[U]{
		resources:         out,
		customPages:       compiledPages,
		clusters:          clusters,
		resourceCluster:   resourceCluster,
		customPageCluster: customPageCluster,
	}, nil
}

// checkClusters validates all menu clusters and cluster sections declared on p and builds the
// compiled cluster table plus the resource/custom-page slug -> cluster-index lookup maps.
func (p *Panel[U]) checkClusters(resourceSlugs, customPageSlugs map[string]bool) ([]compiledCluster, map[string]int, map[string]int, error) {
	var clusters []compiledCluster
	resourceCluster := map[string]int{}
	customPageCluster := map[string]int{}
	clusterSlugs := map[string]bool{}

	var active *compiledCluster
	activeCount := 0
	closeCluster := func() error {
		if active == nil {
			return nil
		}
		if activeCount == 0 {
			return fmt.Errorf("cluster `%s` has no resource. Add at least one .Resource(..) or .CustomPage(..) after .Cluster(%q, ..).", active.slug, active.slug)
		}
		idx := len(clusters)
		clusters = append(clusters, *active)
		for _, sec := range active.sections {
			for _, member := range sec.members {
				if member.customPage {
					customPageCluster[member.slug] = idx
				} else {
					resourceCluster[member.slug] = idx
				}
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
				return nil, nil, nil, err
			}
		case navEntryCluster:
			if err := closeCluster(); err != nil {
				return nil, nil, nil, err
			}
			slug := entry.clusterSlug
			if strings.HasPrefix(slug, "_") {
				return nil, nil, nil, fmt.Errorf("cluster slug `%s` is reserved (slugs starting with `_` are internal endpoints); give the cluster another slug.", slug)
			}
			if slug == "profile" || slug == "login" || slug == "logout" {
				return nil, nil, nil, fmt.Errorf("cluster slug `%s` is a reserved panel page; give the cluster another slug.", slug)
			}
			if !validSlug(slug) {
				return nil, nil, nil, fmt.Errorf("cluster slug `%s` must use lowercase letters, digits and `-` (1 to 64 characters, not starting with `-`).", slug)
			}
			if resourceSlugs[slug] {
				return nil, nil, nil, fmt.Errorf("cluster slug `%s` collides with resource `%s`; give the cluster or resource a unique slug.", slug, slug)
			}
			if customPageSlugs[slug] {
				return nil, nil, nil, fmt.Errorf("cluster slug `%s` collides with custom page `%s`; give the cluster or page a unique slug.", slug, slug)
			}
			if clusterSlugs[slug] {
				return nil, nil, nil, fmt.Errorf("two clusters use the slug `%s`; give each cluster a unique slug.", slug)
			}
			if strings.TrimSpace(entry.label) == "" {
				return nil, nil, nil, fmt.Errorf("cluster `%s` label cannot be empty. Pass a non-empty label to .Cluster(%q, label, icon).", slug, slug)
			}
			clusterSlugs[slug] = true
			active = &compiledCluster{
				slug:  slug,
				label: entry.label,
				icon:  entry.clusterIcon,
			}
		case navEntryClusterSection:
			if active == nil {
				return nil, nil, nil, fmt.Errorf("ClusterSection(%q) called outside a cluster. Call .Cluster(slug, label, icon) before .ClusterSection(..).", entry.label)
			}
			if strings.TrimSpace(entry.label) == "" {
				return nil, nil, nil, fmt.Errorf("cluster `%s` section label cannot be empty. Pass a non-empty label to .ClusterSection(label).", active.slug)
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
			last.members = append(last.members, clusterMember{slug: entry.resource.slug()})
			activeCount++
		case navEntryCustomPage:
			if active == nil || entry.customPage == nil {
				continue
			}
			if len(active.sections) == 0 {
				active.sections = append(active.sections, compiledClusterSection{})
			}
			last := &active.sections[len(active.sections)-1]
			last.members = append(last.members, clusterMember{slug: entry.customPage.slug, customPage: true})
			activeCount++
		}
	}
	if err := closeCluster(); err != nil {
		return nil, nil, nil, err
	}
	return clusters, resourceCluster, customPageCluster, nil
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
			if err := checkFieldVNFormat(where, f); err != nil {
				return err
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
		if err := checkMaskedTable(fmt.Sprintf("`%s` table", whereRel), rel.table); err != nil {
			return err
		}
		if err := checkColumnURLs(whereRel, rel.table.columns, rel.childModel); err != nil {
			return err
		}
		if err := checkNoEditableColumns(fmt.Sprintf("`%s` table", whereRel), rel.table.columns); err != nil {
			return err
		}
		childInfo, err := modelInfoOf(rel.childModel)
		if err != nil {
			return err
		}
		if err := checkSummaryColumns(fmt.Sprintf("`%s` table", whereRel), rel.table.columns, rel.childModel, m.userType, childInfo.Key.Name); err != nil {
			return err
		}
		if err := checkFilterDefaults(whereRel, rel.table.filters); err != nil {
			return err
		}
		if err := checkAdvancedFilters(whereRel, rel.table, models, rel.childModel, m.userType); err != nil {
			return err
		}
		if err := checkTableReorder(whereRel, rel.table, rel.childModel, m.userType); err != nil {
			return err
		}
		if err := checkTableEmptyAction(whereRel, rel.table); err != nil {
			return err
		}
		if err := checkTableCustomizable(fmt.Sprintf("`%s` table", whereRel), rel.table); err != nil {
			return err
		}
		if err := checkNoTableShortcuts(fmt.Sprintf("`%s` table", whereRel), rel.table); err != nil {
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
			if err := checkForm(whereRel, rel.form, rel.childModel, "", m.userType, false); err != nil {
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

func checkKeepOnCreateAnother(where string, f compiledField, modelType reflect.Type, keyColName string, userType reflect.Type) error {
	if !f.keepOnCreateAnother {
		return nil
	}
	if _, isUpload := f.node.(schema.FileUploadField); f.upload != nil || isUpload {
		return fmt.Errorf("%s: Field `%s` cannot use keep_on_create_another().", where, f.name)
	}
	if modelType != nil && len(f.source.Index) > 0 {
		if modelType.FieldByIndex(f.source.Index).Tag.Get("json") == "-" {
			return fmt.Errorf("%s: Field `%s` cannot use keep_on_create_another().", where, f.name)
		}
	}
	isPK := keyColName != "" && (f.name == keyColName || f.source.Name == keyColName)
	isUserModel := modelType != nil && userType != nil && modelType == userType
	if commands.SensitiveReason(f.name, false, isPK, isUserModel) != commands.ReasonNone {
		return fmt.Errorf("%s: Field `%s` cannot use keep_on_create_another().", where, f.name)
	}
	return nil
}

func checkForm(slug string, cf *compiledForm, modelType reflect.Type, keyColName string, userType reflect.Type, allowOptionsUsing bool) error {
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
		if f.name == "_expected_version" {
			return fmt.Errorf("`%s` form: field `_expected_version` is reserved for optimistic concurrency checks; rename the field.", slug)
		}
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
		if err := checkKeepOnCreateAnother(fmt.Sprintf("`%s` form", slug), f, modelType, keyColName, userType); err != nil {
			return err
		}
		if err := checkFieldVNFormat(fmt.Sprintf("`%s` form", slug), f); err != nil {
			return err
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
		if err := checkKeepOnCreateAnother(rWhere, *sf, nil, "", userType); err != nil {
			return err
		}
		if err := checkFieldVNFormat(rWhere, *sf); err != nil {
			return err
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
		if c.hasLines && (c.lines < 2 || c.lines > 4) {
			return fmt.Errorf("`%s` table: column `%s` Lines(%d) must be between 2 and 4.", where, c.name, c.lines)
		}
		if c.hasMinWidth && (c.minWidth < 80 || c.minWidth > 600) {
			return fmt.Errorf("`%s` table: column `%s` MinWidth(%d) must be between 80 and 600.", where, c.name, c.minWidth)
		}
	}
	return nil
}

func checkFieldVNFormat(where string, f compiledField) error {
	if f.phoneE164 && f.vnFormat != schema.VNTextFormatPhone && f.vnFormat != schema.VNTextFormatPhoneWithLandline {
		return fmt.Errorf("%s: text field `%s` uses .VNPhoneE164() without .VNPhone() or .VNPhoneWithLandline(); add .VNPhone() or remove .VNPhoneE164().", where, f.name)
	}
	return nil
}

func checkMaskedColumns(whereTable string, cols []compiledColumn) error {
	for _, c := range cols {
		if !c.mask.enabled() {
			continue
		}
		if c.copyable {
			return fmt.Errorf("%s: masked text column `%s` cannot use .Copyable(); remove .Copyable().", whereTable, c.name)
		}
		if c.editable {
			return fmt.Errorf("%s: masked text column `%s` cannot use .Editable(); edit sensitive values on the resource form.", whereTable, c.name)
		}
		if c.mask.kind == maskVNID {
			if c.searchable {
				return fmt.Errorf("%s: .MaskVNID() column `%s` cannot use .Searchable() because searching leaks personal ID digits.", whereTable, c.name)
			}
			if c.sortable {
				return fmt.Errorf("%s: .MaskVNID() column `%s` cannot use .Sortable() because sorting leaks personal ID prefixes.", whereTable, c.name)
			}
		}
	}
	return nil
}

func checkMaskedTable(whereTable string, tbl *compiledTable) error {
	if err := checkMaskedColumns(whereTable, tbl.columns); err != nil {
		return err
	}
	for _, c := range tbl.columns {
		if c.mask.kind != maskVNID {
			continue
		}
		if (tbl.sort != nil && tbl.sort.Name == c.source.Name) || (tbl.schema.DefaultSort != nil && tbl.schema.DefaultSort.Column == c.name) {
			return fmt.Errorf("%s: DefaultSort cannot target .MaskVNID() column `%s`.", whereTable, c.name)
		}
		for _, flt := range tbl.filters {
			if flt.source.Name == c.source.Name || flt.name == c.name {
				return fmt.Errorf("%s: filter `%s` cannot target .MaskVNID() column `%s`.", whereTable, flt.name, c.name)
			}
		}
		for _, adv := range tbl.advancedFilters {
			if adv.source.Name == c.source.Name || adv.schema.Name == c.name {
				return fmt.Errorf("%s: advanced filter `%s` cannot target .MaskVNID() column `%s`.", whereTable, adv.schema.Name, c.name)
			}
		}
	}
	return nil
}

func checkGlobalSearchVNID(m *resourceMeta) error {
	for _, colName := range m.globalSearchColumnNames() {
		isMaskedID := slices.ContainsFunc(m.table.columns, func(c compiledColumn) bool {
			return c.source.Name == colName && c.mask.kind == maskVNID
		})
		isCCCDField := m.form != nil && slices.ContainsFunc(m.form.fields, func(f compiledField) bool {
			return f.name == colName && f.vnFormat == schema.VNTextFormatCCCD
		})
		if isMaskedID || isCCCDField {
			return fmt.Errorf("`%s` global search: personal ID column `%s` (`MaskVNID` / `VNIDCard`) cannot be indexed in global search. Remove it from GlobalSearchColumns.", m.slug, colName)
		}
	}
	return nil
}

func checkNoEditableColumns(whereTable string, cols []compiledColumn) error {
	for _, c := range cols {
		if c.editable {
			return fmt.Errorf("%s: column `%s` uses .Editable(), which is only supported on a resource's main Table; remove .Editable().", whereTable, c.name)
		}
	}
	return nil
}

func checkNoSummaryColumns(whereTable string, cols []compiledColumn) error {
	for _, c := range cols {
		if len(columnSummaries(c)) > 0 {
			return fmt.Errorf("%s: column `%s` declares column summaries, which are only supported on paginated tables (Resource.Table, RelationManager.Table, or PageTable); remove .Sum()/.Avg()/.Min()/.Max().", whereTable, c.name)
		}
	}
	return nil
}

func columnSummaries(c compiledColumn) []schema.SummaryKind {
	if len(c.summaries) > 0 {
		return c.summaries
	}
	switch node := c.node.(type) {
	case schema.NumberColumn:
		return node.Summaries
	case schema.MoneyColumn:
		return node.Summaries
	default:
		return nil
	}
}

func isNumericModelFieldType(t reflect.Type) bool {
	if t.Kind() == reflect.Pointer {
		t = t.Elem()
	}
	switch t.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
		reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64,
		reflect.Float32, reflect.Float64:
		return true
	}
	return false
}

func checkSummaryColumns(whereTable string, cols []compiledColumn, modelType, userType reflect.Type, keyColName string) error {
	isUserModel := modelType == userType
	for _, c := range cols {
		summaries := columnSummaries(c)
		if len(summaries) == 0 {
			continue
		}
		switch c.node.(type) {
		case schema.NumberColumn, schema.MoneyColumn:
		default:
			return fmt.Errorf("%s: column `%s` cannot declare column summaries because it is not a numeric or money column.", whereTable, c.name)
		}
		if len(summaries) > 4 {
			return fmt.Errorf("%s: column `%s` declares %d summary operations; at most 4 (sum, avg, min, max).", whereTable, c.name, len(summaries))
		}
		seen := make(map[schema.SummaryKind]bool, len(summaries))
		for _, kind := range summaries {
			switch kind {
			case schema.SummarySum, schema.SummaryAvg, schema.SummaryMin, schema.SummaryMax:
			default:
				return fmt.Errorf("%s: column `%s` has unknown summary kind `%s`.", whereTable, c.name, kind)
			}
			if seen[kind] {
				return fmt.Errorf("%s: column `%s` lists duplicate summary operation `%s`.", whereTable, c.name, kind)
			}
			seen[kind] = true
		}
		if c.relation != nil {
			return fmt.Errorf("%s: relationship column `%s` cannot declare column summaries.", whereTable, c.name)
		}
		if !plainIdentifier(c.source.Name) {
			return fmt.Errorf("%s: summary column `%s` must have a plain identifier name (letters, digits, `_`).", whereTable, c.source.Name)
		}
		if keyColName != "" && c.source.Name == keyColName {
			return fmt.Errorf("%s: primary-key column `%s` cannot declare column summaries.", whereTable, c.source.Name)
		}
		if strings.HasSuffix(c.source.Name, "_id") {
			return fmt.Errorf("%s: foreign-key column `%s` cannot declare column summaries.", whereTable, c.source.Name)
		}
		sf := modelType.FieldByIndex(c.source.Index)
		if !isNumericModelFieldType(sf.Type) {
			return fmt.Errorf("%s: column `%s` field `%s` is not a numeric type and cannot declare column summaries.", whereTable, c.name, sf.Name)
		}
		if sf.Tag.Get("json") == "-" {
			return fmt.Errorf("%s: column `%s` is blocked from column summaries because it is sensitive (json:\"-\").", whereTable, c.source.Name)
		}
		if why := commands.SensitiveReason(c.source.Name, false, keyColName != "" && c.source.Name == keyColName, isUserModel); why != commands.ReasonNone {
			return fmt.Errorf("%s: column `%s` is blocked from column summaries because it is sensitive (%s).", whereTable, c.source.Name, why.Text(commands.En))
		}
	}
	return nil
}

func checkEditableColumns(m *resourceMeta) error {
	whereTable := fmt.Sprintf("`%s` table", m.slug)
	isUserModel := m.model.Type == m.userType
	for _, c := range m.table.columns {
		if !c.editable {
			continue
		}
		if c.relation != nil {
			return fmt.Errorf("%s: relationship column `%s` cannot use .Editable(); edit belongs_to relationships on `%s` form.", whereTable, c.name, m.slug)
		}
		if tc, isText := c.node.(schema.TextColumn); c.url != nil || (isText && tc.Link != "") {
			return fmt.Errorf("%s: link column `%s` cannot combine .URL(..) with .Editable(); remove one of them.", whereTable, c.name)
		}
		if c.source.Name == m.model.Key.Name {
			return fmt.Errorf("%s: primary-key column `%s` cannot use .Editable().", whereTable, c.source.Name)
		}
		if strings.HasSuffix(c.source.Name, "_id") {
			return fmt.Errorf("%s: foreign-key column `%s` cannot use .Editable(); edit relationships on `%s` form.", whereTable, c.source.Name, m.slug)
		}
		sf := m.model.Type.FieldByIndex(c.source.Index)
		if sf.Tag.Get("json") == "-" {
			return fmt.Errorf("%s: column `%s` is blocked from .Editable() because it is sensitive (json:\"-\").", whereTable, c.source.Name)
		}
		if why := commands.SensitiveReason(c.source.Name, false, false, isUserModel); why != commands.ReasonNone {
			return fmt.Errorf("%s: column `%s` is blocked from .Editable() because it is sensitive (%s).", whereTable, c.source.Name, why.Text(commands.En))
		}
		var field *compiledField
		if m.form != nil {
			for i := range m.form.fields {
				if m.form.fields[i].name == c.name {
					field = &m.form.fields[i]
					break
				}
			}
		}
		if field == nil {
			return fmt.Errorf("%s: editable column `%s` has no matching field `%s` in `%s` form; add the field to Resource.Form or remove .Editable().", whereTable, c.name, c.name, m.slug)
		}
		if !m.updates {
			return fmt.Errorf("%s: editable column `%s` requires Resource.Update (UpdateWith) to be configured on `%s`.", whereTable, c.name, m.slug)
		}
		if field.disabled {
			return fmt.Errorf("%s: editable column `%s` matches a statically .Disabled() field in `%s` form; remove .Disabled() or .Editable().", whereTable, c.name, m.slug)
		}
		if field.relation != nil || field.manyToMany != "" || field.joinIndex != nil {
			return fmt.Errorf("%s: editable column `%s` matches a relationship field in `%s` form; foreign-key and belongs_to_many fields cannot use .Editable().", whereTable, c.name, m.slug)
		}
		switch colNode := c.node.(type) {
		case schema.TextColumn:
			switch field.node.(type) {
			case schema.TextField, schema.TextareaField:
			default:
				return fmt.Errorf("%s: editable column `%s` is incompatible with form field `%s` (kind `%s`).", whereTable, c.name, c.name, fieldKindName(field.node))
			}
		case schema.NumberColumn:
			if _, ok := field.node.(schema.NumberField); !ok {
				return fmt.Errorf("%s: editable column `%s` is incompatible with form field `%s` (kind `%s`).", whereTable, c.name, c.name, fieldKindName(field.node))
			}
		case schema.ToggleColumn:
			if _, ok := field.node.(schema.ToggleField); !ok {
				return fmt.Errorf("%s: editable column `%s` is incompatible with form field `%s` (kind `%s`).", whereTable, c.name, c.name, fieldKindName(field.node))
			}
		case schema.MoneyColumn:
			fldNode, ok := field.node.(schema.MoneyField)
			if !ok {
				return fmt.Errorf("%s: editable column `%s` is incompatible with form field `%s` (kind `%s`).", whereTable, c.name, c.name, fieldKindName(field.node))
			}
			colDec, fldDec := 0, 0
			if colNode.Decimals != nil {
				colDec = *colNode.Decimals
			}
			if fldNode.Decimals != nil {
				fldDec = *fldNode.Decimals
			}
			if colNode.Currency != fldNode.Currency || colDec != fldDec {
				return fmt.Errorf("%s: editable money column `%s` (%s, decimals=%d) does not match form MoneyInput (%s, decimals=%d).", whereTable, c.name, colNode.Currency, colDec, fldNode.Currency, fldDec)
			}
		case schema.BadgeColumn:
			switch fldNode := field.node.(type) {
			case schema.SelectField:
				if fldNode.OptionsFromServer || field.optionsUsing != nil {
					return fmt.Errorf("%s: editable badge column `%s` cannot pair with a Select.OptionsUsing(..) field; use static .Option(..) on `%s` form or remove .Editable().", whereTable, c.name, m.slug)
				}
				if len(fldNode.Options) == 0 {
					return fmt.Errorf("%s: editable badge column `%s` requires static .Option(..) on the matching Select field in `%s` form.", whereTable, c.name, m.slug)
				}
				if err := checkEditableBadgeOptions(whereTable, c, func(v string) bool {
					return slices.ContainsFunc(fldNode.Options, func(o schema.Choice) bool { return o.Value == v })
				}); err != nil {
					return err
				}
			case schema.RadioField:
				if len(fldNode.Options) == 0 {
					return fmt.Errorf("%s: editable badge column `%s` requires at least one option on the matching Radio field in `%s` form.", whereTable, c.name, m.slug)
				}
				if err := checkEditableBadgeOptions(whereTable, c, func(v string) bool {
					return slices.ContainsFunc(fldNode.Options, func(o schema.ChoiceWithDescription) bool { return o.Value == v })
				}); err != nil {
					return err
				}
			default:
				return fmt.Errorf("%s: editable column `%s` is incompatible with form field `%s` (kind `%s`).", whereTable, c.name, c.name, fieldKindName(field.node))
			}
		default:
			return fmt.Errorf("%s: editable column `%s` is incompatible with form field `%s` (kind `%s`).", whereTable, c.name, c.name, fieldKindName(field.node))
		}
	}
	return nil
}

func checkEditableBadgeOptions(whereTable string, c compiledColumn, inForm func(string) bool) error {
	if !c.editableOptionsSet {
		return nil
	}
	if len(c.editableOptions) == 0 {
		return fmt.Errorf("%s: editable badge column `%s` EditableOptions(..) must list at least one choice.", whereTable, c.name)
	}
	for _, choice := range c.editableOptions {
		if !inForm(choice.Value) {
			return fmt.Errorf("%s: editable badge column `%s` EditableOptions(..) value `%s` is not among the matching form field's static options.", whereTable, c.name, choice.Value)
		}
	}
	return nil
}

func checkColumnURLs(where string, cols []compiledColumn, modelType reflect.Type) error {
	for _, c := range cols {
		if c.download && c.url == nil {
			return fmt.Errorf("`%s` table: column `%s` sets Download() without URL(..); add .URL(..) or remove .Download().", where, c.name)
		}
		if c.external != linkSameSite && c.url == nil {
			return fmt.Errorf("`%s` table: column `%s` sets ExternalURL() without URL(..); add .URL(..) or remove .ExternalURL().", where, c.name)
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
		if e.external != linkSameSite && e.url == nil {
			return fmt.Errorf("`%s` infolist: entry `%s` sets ExternalURL() without URL(..); add .URL(..) or remove .ExternalURL().", where, e.name)
		}
		if e.url != nil && modelType != nil && e.url.modelType != modelType {
			return fmt.Errorf("`%s` infolist: entry `%s` URL(..) model type `%s` does not match resource model `%s`.", where, e.name, e.url.modelType, modelType)
		}
	}
	return nil
}

func checkFilterDefaults(where string, filters []compiledFilter) error {
	for _, f := range filters {
		if !plainIdentifier(f.source.Name) {
			return fmt.Errorf("`%s` table: filter `%s` column `%s` must have a plain identifier (letters, digits, `_`).", where, f.name, f.source.Name)
		}
		if f.hasDefault && len(f.choices) > 0 && !slices.Contains(f.choices, f.defaultVal) {
			return fmt.Errorf("`%s` table: filter `%s` Default(%q) is not among its static options; pick one of the declared options.", where, f.name, f.defaultVal)
		}
		if f.dateRange {
			checkDateAttr := func(attr, raw string) (*civilDate, error) {
				if raw == "" {
					return nil, nil
				}
				d, ok := parseISODateStrict(raw)
				if !ok {
					return nil, fmt.Errorf("`%s` table: date_range filter `%s` `%s` `%s` must be a valid calendar date in `YYYY-MM-DD` format.", where, f.name, attr, raw)
				}
				return &d, nil
			}
			defFrom, err := checkDateAttr("default_from", f.defaultFrom)
			if err != nil {
				return err
			}
			defTo, err := checkDateAttr("default_to", f.defaultTo)
			if err != nil {
				return err
			}
			minD, err := checkDateAttr("min_date", f.rawMinDate)
			if err != nil {
				return err
			}
			maxD, err := checkDateAttr("max_date", f.rawMaxDate)
			if err != nil {
				return err
			}
			if defFrom != nil && defTo != nil && compareCivilDate(*defFrom, *defTo) > 0 {
				return fmt.Errorf("`%s` table: date_range filter `%s` `default_from` (`%s`) cannot be after `default_to` (`%s`).", where, f.name, f.defaultFrom, f.defaultTo)
			}
			if minD != nil && maxD != nil && compareCivilDate(*minD, *maxD) > 0 {
				return fmt.Errorf("`%s` table: date_range filter `%s` `min_date` (`%s`) cannot be after `max_date` (`%s`).", where, f.name, f.rawMinDate, f.rawMaxDate)
			}
			if minD != nil && ((defFrom != nil && compareCivilDate(*defFrom, *minD) < 0) || (defTo != nil && compareCivilDate(*defTo, *minD) < 0)) {
				return fmt.Errorf("`%s` table: date_range filter `%s` default range falls before `min_date` (`%s`).", where, f.name, f.rawMinDate)
			}
			if maxD != nil && ((defFrom != nil && compareCivilDate(*defFrom, *maxD) > 0) || (defTo != nil && compareCivilDate(*defTo, *maxD) > 0)) {
				return fmt.Errorf("`%s` table: date_range filter `%s` default range falls after `max_date` (`%s`).", where, f.name, f.rawMaxDate)
			}
		}
	}
	return nil
}

func checkAdvancedFilters(where string, tbl *compiledTable, models map[reflect.Type]bool, modelType, userType reflect.Type) error {
	seenExplicit := make(map[string]bool, len(tbl.explicitAdvancedNames))
	for _, name := range tbl.explicitAdvancedNames {
		if seenExplicit[name] {
			return fmt.Errorf("`%s` table: duplicate `AdvancedFilterField` `%s`; declare each field once.", where, name)
		}
		seenExplicit[name] = true
	}
	isUserModel := modelType != nil && userType != nil && modelType == userType
	seen := make(map[string]bool, len(tbl.advancedFilters))
	for _, adv := range tbl.advancedFilters {
		name := adv.schema.Name
		if !validFieldName(name) || !plainIdentifier(adv.source.Name) {
			return fmt.Errorf("`%s` table: advanced filter `%s` (column `%s`) must use a plain identifier (letters, digits, `_`).", where, name, adv.source.Name)
		}
		if strings.TrimSpace(adv.schema.Label) == "" {
			return fmt.Errorf("`%s` table: advanced filter `%s` label cannot be empty.", where, name)
		}
		if seen[name] {
			return fmt.Errorf("`%s` table: duplicate advanced filter `%s`.", where, name)
		}
		seen[name] = true
		if adv.source.Name == "deleted_at" || name == "deleted_at" {
			return fmt.Errorf("`%s` table: advanced filter `%s` cannot target `deleted_at`; use the trash filter (`?trashed=`) instead.", where, name)
		}
		reason := commands.ForbiddenInGlobalSearch(adv.source.Name)
		if reason == commands.ReasonNone {
			reason = commands.ForbiddenInGlobalSearch(name)
		}
		if reason != commands.ReasonNone {
			return fmt.Errorf("`%s` table: sensitive column `%s` (%s) cannot be exposed in `advanced_filters`.", where, name, reason.Text(commands.En))
		}
		if modelType != nil && len(adv.source.Index) > 0 {
			sf := modelType.FieldByIndex(adv.source.Index)
			if sf.Tag.Get("json") == "-" || commands.SensitiveReason(adv.source.Name, false, false, isUserModel) == commands.ReasonCredential {
				return fmt.Errorf("`%s` table: sensitive column `%s` (credential) cannot be exposed in `advanced_filters`.", where, name)
			}
		}
		if adv.relation != nil {
			if !models[adv.relation.target.Type] {
				return fmt.Errorf("`%s` uses a relationship to `%s`, but the panel has no resource for `%s`. Add one with .Resource(..): its Query and policies decide which records the relationship may show.",
					where, adv.relation.target.Type, adv.relation.target.Type)
			}
			if !plainIdentifier(adv.source.Name) || !plainIdentifier(adv.relation.title.Name) {
				return fmt.Errorf("`%s` table: advanced filter `%s` relationship must use plain identifiers.", where, name)
			}
			if !isStringColumnType(adv.relation.title.Type) {
				return fmt.Errorf("`%s` table: advanced filter `%s` `belongs_to` must target a string column on `%s`.", where, name, adv.relation.target.Type)
			}
		}
		switch adv.schema.Kind {
		case schema.FilterFieldSelect:
			if len(adv.schema.Options) == 0 {
				return fmt.Errorf("`%s` table: select advanced filter `%s` needs at least one option via `.Option(..)`.", where, name)
			}
			optSeen := make(map[string]bool, len(adv.schema.Options))
			for _, opt := range adv.schema.Options {
				if strings.TrimSpace(opt.Label) == "" {
					return fmt.Errorf("`%s` table: select advanced filter `%s` option `%s` cannot have an empty label.", where, name, opt.Value)
				}
				if optSeen[opt.Value] {
					return fmt.Errorf("`%s` table: select advanced filter `%s` has duplicate option value `%s`.", where, name, opt.Value)
				}
				optSeen[opt.Value] = true
			}
		case schema.FilterFieldMoney:
			cur := adv.schema.Currency
			if cur != "" && (len(cur) != 3 || cur[0] < 'A' || cur[0] > 'Z' || cur[1] < 'A' || cur[1] > 'Z' || cur[2] < 'A' || cur[2] > 'Z') {
				return fmt.Errorf("`%s` table: money advanced filter `%s` currency `%s` must be a 3-letter uppercase ISO 4217 code such as `VND`.", where, name, cur)
			}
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

func checkTableCustomizable(whereTable string, tbl *compiledTable) error {
	if !tbl.customizable {
		if len(tbl.defaultHidden) > 0 {
			return fmt.Errorf("%s: `default_hidden` requires `customizable()` on the same table.", whereTable)
		}
		if len(tbl.lockedColumns) > 0 {
			return fmt.Errorf("%s: `locked_columns` requires `customizable()` on the same table.", whereTable)
		}
		return nil
	}
	if len(tbl.columns) > tablePrefMaxColumns {
		return fmt.Errorf("%s: a customizable table may declare at most %d columns (got %d).", whereTable, tablePrefMaxColumns, len(tbl.columns))
	}
	declared := make(map[string]bool, len(tbl.columns))
	for _, cc := range tbl.columns {
		declared[cc.name] = true
	}
	seenLocked := make(map[string]bool, len(tbl.lockedColumns))
	for _, name := range tbl.lockedColumns {
		if seenLocked[name] {
			return fmt.Errorf("%s: `locked_columns` lists column `%s` more than once; remove duplicate names.", whereTable, name)
		}
		seenLocked[name] = true
		if !declared[name] {
			return fmt.Errorf("%s: `locked_columns` names unknown column `%s`; declare the column on this table first.", whereTable, name)
		}
	}
	seenHidden := make(map[string]bool, len(tbl.defaultHidden))
	for _, name := range tbl.defaultHidden {
		if seenHidden[name] {
			return fmt.Errorf("%s: `default_hidden` lists column `%s` more than once; remove duplicate names.", whereTable, name)
		}
		seenHidden[name] = true
		if !declared[name] {
			return fmt.Errorf("%s: `default_hidden` names unknown column `%s`; declare the column on this table first.", whereTable, name)
		}
	}
	locked := tbl.resolvedLockedColumns()
	lockedSet := make(map[string]bool, len(locked))
	for _, name := range locked {
		lockedSet[name] = true
	}
	for _, name := range tbl.defaultHidden {
		if lockedSet[name] {
			return fmt.Errorf("%s: column `%s` cannot be both locked and in `default_hidden`.", whereTable, name)
		}
	}
	return nil
}

func checkTableShortcuts(whereTable string, tbl *compiledTable, modelType, userType reflect.Type, panelHasSavedViews bool) error {
	if tbl.savedViews && !panelHasSavedViews {
		return fmt.Errorf("%s: enables .SavedViews(), but the panel did not enable .SavedViews(tinoleaf.NewSavedViews[U]()).", whereTable)
	}
	if len(tbl.tabs) > savedViewsMaxTabsPerTable {
		return fmt.Errorf("%s: declares %d tabs; at most %d tabs are allowed per table.", whereTable, len(tbl.tabs), savedViewsMaxTabsPerTable)
	}
	seenSlugs := make(map[string]bool, len(tbl.tabs))
	for i, tab := range tbl.tabs {
		if tab.nilEntry {
			return fmt.Errorf("%s: nil TableTab at index %d.", whereTable, i+1)
		}
		slug := tab.schema.Slug
		if !validSlug(slug) {
			return fmt.Errorf("%s: tab slug `%s` must use lowercase letters, digits, and `-` (1 to 64 chars).", whereTable, slug)
		}
		if seenSlugs[slug] {
			return fmt.Errorf("%s: two tabs use the slug `%s`.", whereTable, slug)
		}
		seenSlugs[slug] = true
		if strings.TrimSpace(tab.schema.Label) == "" {
			return fmt.Errorf("%s: tab `%s` label cannot be empty.", whereTable, slug)
		}
		if modelType != nil && tab.modelType != modelType {
			return fmt.Errorf("%s: tab `%s` model type `%s` does not match table model `%s`.", whereTable, slug, tab.modelType, modelType)
		}
		if userType != nil && tab.userType != userType {
			return fmt.Errorf("%s: tab `%s` user type `%s` does not match panel user `%s`.", whereTable, slug, tab.userType, userType)
		}
		if tab.schema.IsAll {
			if tab.hasQuery {
				return fmt.Errorf("%s: tab `%s` is marked as `all` and must not also declare .Query(..).", whereTable, slug)
			}
		} else if !tab.hasQuery {
			return fmt.Errorf("%s: tab `%s` needs .Query(func(q, user) ...) (or use NewAllTableTab(..) for the unfiltered tab).", whereTable, slug)
		}
	}
	if tbl.defaultTabExplicit {
		def := tbl.schema.DefaultTab
		if len(tbl.tabs) == 0 {
			return fmt.Errorf("%s: .DefaultTab(%q) requires at least one .Tab(..) on the same table.", whereTable, def)
		}
		if !seenSlugs[def] {
			return fmt.Errorf("%s: default_tab `%s` does not match any declared tab on this table.", whereTable, def)
		}
	}
	return nil
}

func checkNoTableShortcuts(whereTable string, tbl *compiledTable) error {
	if len(tbl.tabs) > 0 || tbl.defaultTabExplicit {
		return fmt.Errorf("%s: preset .Tab(..) shortcuts are only supported on top-level resource list tables.", whereTable)
	}
	if tbl.savedViews {
		return fmt.Errorf("%s: .SavedViews() is only supported on top-level resource list tables.", whereTable)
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

func (p *Panel[U]) checkCustomPages(resources []resourceRuntime[U], models map[reflect.Type]bool) ([]*compiledCustomPage[U], error) {
	userType := reflect.TypeFor[U]()
	var out []*compiledCustomPage[U]
	for _, decl := range p.declaredCustomPages() {
		wherePage := fmt.Sprintf("custom page `%s`", decl.slug)
		if strings.TrimSpace(decl.title) == "" || utf8.RuneCountInString(decl.title) > 120 {
			return nil, fmt.Errorf("%s: title must be 1 to 120 characters.", wherePage)
		}
		if decl.descriptionSet && (strings.TrimSpace(decl.description) == "" || utf8.RuneCountInString(decl.description) > 240) {
			return nil, fmt.Errorf("%s: Description(..) must be 1 to 240 characters.", wherePage)
		}
		if decl.canAccess == nil {
			return nil, fmt.Errorf("%s: missing CanAccess(..). Every custom page must declare its authorization policy explicitly.", wherePage)
		}

		var compiledActions []*compiledAction
		seenActions := map[string]bool{}
		for _, ha := range decl.headerActions {
			if ha == nil {
				return nil, fmt.Errorf("%s: nil header action.", wherePage)
			}
			ca, err := compileAction(ha.headerActionDef(), actionSlotListHeader, resolver{where: wherePage + " header actions"})
			if err != nil {
				return nil, err
			}
			if err := checkCustomPageHeaderAction(decl.slug, ca, userType, models, seenActions); err != nil {
				return nil, err
			}
			compiledActions = append(compiledActions, ca)
		}

		var compiledBlocks []compiledCustomPageBlock[U]
		seenBlockIDs := map[string]bool{}
		checkBlockID := func(id string) error {
			if !validSlug(id) {
				return fmt.Errorf("%s: block id `%s` must use lowercase letters, digits and `-` (1 to 64 characters).", wherePage, id)
			}
			if seenBlockIDs[id] {
				return fmt.Errorf("%s: two blocks use the id `%s`; give each block on `%s` a unique id.", wherePage, id, decl.slug)
			}
			seenBlockIDs[id] = true
			return nil
		}

		for _, blk := range decl.blocks {
			switch {
			case blk.hasWidgets:
				if err := checkBlockID(blk.widgetID); err != nil {
					return nil, err
				}
				if blk.widgetTitle != "" && (strings.TrimSpace(blk.widgetTitle) == "" || utf8.RuneCountInString(blk.widgetTitle) > 120) {
					return nil, fmt.Errorf("%s widgets block `%s`: title must be 1 to 120 characters.", wherePage, blk.widgetID)
				}
				if len(blk.widgets) == 0 {
					return nil, fmt.Errorf("%s widgets block `%s`: must include at least one widget.", wherePage, blk.widgetID)
				}
				compiledBlocks = append(compiledBlocks, compiledCustomPageBlock[U]{
					widgetID:    blk.widgetID,
					widgetTitle: blk.widgetTitle,
					widgets:     blk.widgets,
				})
			case blk.table != nil:
				ct, err := blk.table.compilePageTable(decl.slug, resources, models)
				if err != nil {
					return nil, err
				}
				if err := checkBlockID(ct.blockID()); err != nil {
					return nil, err
				}
				compiledBlocks = append(compiledBlocks, compiledCustomPageBlock[U]{table: ct})
			case blk.form != nil:
				cf, err := blk.form.compilePageForm(decl.slug, userType, models)
				if err != nil {
					return nil, err
				}
				if err := checkBlockID(cf.id); err != nil {
					return nil, err
				}
				compiledBlocks = append(compiledBlocks, compiledCustomPageBlock[U]{form: cf})
			}
		}

		out = append(out, &compiledCustomPage[U]{
			slug:               decl.slug,
			title:              decl.title,
			icon:               decl.icon,
			description:        decl.description,
			hiddenInNavigation: decl.hiddenInNavigation,
			canAccess:          decl.canAccess,
			navigationBadge:    decl.navigationBadge,
			headerActions:      compiledActions,
			blocks:             compiledBlocks,
		})
	}
	return out, nil
}

func checkCustomPageHeaderAction(pageSlug string, action *compiledAction, userType reflect.Type, models map[reflect.Type]bool, seen map[string]bool) error {
	name := action.name
	where := fmt.Sprintf("custom page `%s` header action `%s`", pageSlug, name)
	if slices.Contains(reservedActionNames, name) {
		return fmt.Errorf("%s: `%s` is a reserved action name and cannot be used for a custom action.", where, name)
	}
	if !validSlug(name) {
		return fmt.Errorf("%s: action name `%s` must use lowercase letters, digits and `-`.", where, name)
	}
	if seen[name] {
		return fmt.Errorf("custom page `%s`: two header actions use the name `%s`.", pageSlug, name)
	}
	seen[name] = true
	if strings.TrimSpace(action.schema.Label) == "" {
		return fmt.Errorf("%s: action label cannot be empty.", where)
	}
	if action.userType != nil && action.userType != userType {
		return fmt.Errorf("%s: user type `%s` does not match panel user `%s`.", where, action.userType, userType)
	}
	if !action.hasCanRun {
		return fmt.Errorf("%s: missing CanRun(..). Every custom action must declare its authorization policy explicitly.", where)
	}
	if action.isLink() {
		if action.hasHandle || len(action.fields) > 0 || action.schema.Confirm != nil {
			return fmt.Errorf("%s: link action with URL(..) cannot also set Handle(..), Field(..) or Confirm*(..).", where)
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
		if f.upload != nil {
			return fmt.Errorf("%s: dialog field `%s` is a `NewFileUpload`, which an action dialog does not take.", where, f.name)
		}
		if f.manyToMany != "" {
			return fmt.Errorf("%s: dialog field `%s` uses NewMultiSelectRelation, which only works in the resource form.", where, f.name)
		}
		if f.repeater != nil {
			return fmt.Errorf("%s: dialog field `%s` is a `Repeater`, which is not supported in action dialogs.", where, f.name)
		}
		if commands.SensitiveReason(f.name, false, false, false) == commands.ReasonCredential {
			return fmt.Errorf("%s: dialog field `%s` is blocked because it is sensitive (credential).", where, f.name)
		}
		if f.relation != nil && !models[f.relation.target.Type] {
			return fmt.Errorf("%s uses a relationship to `%s`, but the panel has no resource for `%s`.", where, f.relation.target.Type, f.relation.target.Type)
		}
		if f.validate != nil {
			if err := f.validate(f.name); err != nil {
				return fmt.Errorf("%s: %v", where, err)
			}
		}
		if err := checkKeepOnCreateAnother(where, f, nil, "", userType); err != nil {
			return err
		}
		if err := checkFieldVNFormat(where, f); err != nil {
			return err
		}
	}
	if err := checkScopeConditions(where, action.fields, nil); err != nil {
		return err
	}
	return checkScopeOptionsUsing(where, action.fields, userType, true)
}

func (b *PageTable[M, U]) compilePageTable(pageSlug string, resources []resourceRuntime[U], models map[reflect.Type]bool) (compiledPageTableRuntime[U], error) {
	where := fmt.Sprintf("custom page `%s` table `%s`", pageSlug, b.id)
	if strings.TrimSpace(b.title) == "" || utf8.RuneCountInString(b.title) > 120 {
		return nil, fmt.Errorf("%s: title must be 1 to 120 characters.", where)
	}
	if b.descriptionSet && (strings.TrimSpace(b.description) == "" || utf8.RuneCountInString(b.description) > 240) {
		return nil, fmt.Errorf("%s: Description(..) must be 1 to 240 characters.", where)
	}
	if b.resource == nil {
		return nil, fmt.Errorf("%s: target resource is nil; pass a registered *Resource[M, U] to NewPageTable.", where)
	}
	typedRes, ok := b.resource.(*Resource[M, U])
	if !ok {
		return nil, fmt.Errorf("%s: resource model `%s` does not match PageTable model `%s`.", where, b.resource.modelType(), reflect.TypeFor[M]())
	}
	var runtime *compiledResource[M, U]
	for _, rt := range resources {
		if c, ok := rt.(*compiledResource[M, U]); ok && c.def == typedRes {
			runtime = c
			break
		}
	}
	if runtime == nil {
		return nil, fmt.Errorf("%s: targets resource `%s`, which is not registered in this panel. Add .Resource(..) on the panel first.", where, typedRes.Slug)
	}
	if b.tableFn == nil {
		return nil, fmt.Errorf("%s: missing Table(..). Configure columns via .Table(func(p *M) *Table { return NewTable().Column(..) }).", where)
	}
	proto := new(M)
	rawTable := b.tableFn(proto)
	if rawTable == nil {
		return nil, fmt.Errorf("%s: Table(..) returned nil.", where)
	}
	compiled, err := compileTable(rawTable, resolver{proto: reflect.ValueOf(proto), where: where})
	if err != nil {
		return nil, err
	}
	if len(compiled.columns) == 0 {
		return nil, fmt.Errorf("%s: has no column. Add at least one .Column(..) to the table.", where)
	}
	if t := compiled.schema.PerPage; t != 0 && !slices.Contains([]int{10, 25, 50, 100}, t) {
		return nil, fmt.Errorf("%s: PerPage(%d) must be 10, 25, 50 or 100.", where, t)
	}
	// PageTable is strictly read-only in 0.3.0.
	if len(compiled.schema.BulkActions) > 0 || len(compiled.customBulkActions) > 0 {
		return nil, fmt.Errorf("%s: PageTable is read-only and does not allow bulk actions.", where)
	}
	if len(compiled.headerActions) > 0 {
		return nil, fmt.Errorf("%s: PageTable does not allow table header actions; use CustomPage.HeaderAction(..) instead.", where)
	}
	if compiled.reorder != nil || compiled.beforeReorder != nil {
		return nil, fmt.Errorf("%s: PageTable is read-only and does not allow Reorderable.", where)
	}
	if compiled.csvExport != nil || compiled.csvImport != nil {
		return nil, fmt.Errorf("%s: PageTable does not support CSV export or import; configure CSV on the resource's own list page.", where)
	}
	hasView := false
	for _, act := range compiled.schema.Actions {
		switch act.Type {
		case schema.RowActionView:
			if runtime.m.infolist == nil || len(runtime.m.infolist.entries) == 0 {
				return nil, fmt.Errorf("%s: uses ViewAction, but target resource `%s` has no Infolist.", where, runtime.m.slug)
			}
			hasView = true
		case schema.RowActionEdit:
			if runtime.m.form == nil || !runtime.m.updates {
				return nil, fmt.Errorf("%s: uses EditAction, but target resource `%s` has no edit form.", where, runtime.m.slug)
			}
		default:
			return nil, fmt.Errorf("%s: PageTable is read-only and allows only ViewAction() and EditAction(), not `%s`.", where, act.Type)
		}
	}
	if err := checkColumnLimits(where, compiled.columns); err != nil {
		return nil, err
	}
	if err := checkMaskedTable(where, compiled); err != nil {
		return nil, err
	}
	if err := checkColumnURLs(where, compiled.columns, runtime.m.model.Type); err != nil {
		return nil, err
	}
	if err := checkNoEditableColumns(where, compiled.columns); err != nil {
		return nil, err
	}
	if err := checkSummaryColumns(where, compiled.columns, runtime.m.model.Type, runtime.m.userType, runtime.m.model.Key.Name); err != nil {
		return nil, err
	}
	if err := checkFilterDefaults(where, compiled.filters); err != nil {
		return nil, err
	}
	if err := checkAdvancedFilters(where, compiled, models, runtime.m.model.Type, runtime.m.userType); err != nil {
		return nil, err
	}
	if err := checkTableEmptyAction(where, compiled); err != nil {
		return nil, err
	}
	if err := checkTableCustomizable(where, compiled); err != nil {
		return nil, err
	}
	if err := checkNoTableShortcuts(where, compiled); err != nil {
		return nil, err
	}
	isUserModel := runtime.m.model.Type == runtime.m.userType
	for _, col := range compiled.columns {
		sf := runtime.m.model.Type.FieldByIndex(col.source.Index)
		jsonSkip := sf.Tag.Get("json") == "-"
		if jsonSkip || commands.SensitiveReason(col.source.Name, false, false, isUserModel) == commands.ReasonCredential {
			return nil, fmt.Errorf("%s: column `%s` is blocked because it exposes a sensitive credential field.", where, col.name)
		}
		if col.desc != nil {
			dsf := runtime.m.model.Type.FieldByIndex(col.desc.Index)
			if dsf.Tag.Get("json") == "-" || commands.SensitiveReason(col.desc.Name, false, false, isUserModel) == commands.ReasonCredential {
				return nil, fmt.Errorf("%s: column `%s` description `%s` is blocked because it exposes a sensitive credential field.", where, col.name, col.desc.Name)
			}
		}
		if col.searchable && !plainIdentifier(col.source.Name) {
			return nil, fmt.Errorf("%s: the searchable column `%s` must have a plain name (letters, digits, `_`).", where, col.source.Name)
		}
		if err := checkRelationColumn(where, col); err != nil {
			return nil, err
		}
		if col.relation != nil && !models[col.relation.target.Type] {
			return nil, fmt.Errorf("%s: uses a relationship to `%s`, but the panel has no resource for `%s`.", where, col.relation.target.Type, col.relation.target.Type)
		}
		if _, ok := col.node.(schema.ImageColumn); ok {
			hasUpload := runtime.m.form != nil && slices.ContainsFunc(runtime.m.form.fields, func(f compiledField) bool {
				return f.name == col.name && f.upload != nil
			})
			if !hasUpload {
				return nil, fmt.Errorf("%s: image column `%s` requires a `NewFileUpload` field `%s` on resource `%s`.", where, col.name, col.name, runtime.m.slug)
			}
		}
	}
	for _, flt := range compiled.filters {
		if flt.relation != nil && !models[flt.relation.target.Type] {
			return nil, fmt.Errorf("%s: filter `%s` uses a relationship to `%s`, but the panel has no resource for `%s`.", where, flt.name, flt.relation.target.Type, flt.relation.target.Type)
		}
	}
	compiled.schema.QuickView = false
	return &compiledPageTable[M, U]{
		id:          b.id,
		title:       b.title,
		description: b.description,
		runtime:     runtime,
		table:       compiled,
		narrow:      b.narrow,
		hasView:     hasView,
	}, nil
}

func (b *PageForm[In, U]) compilePageForm(pageSlug string, userType reflect.Type, models map[reflect.Type]bool) (*compiledPageForm[U], error) {
	where := fmt.Sprintf("custom page `%s` form `%s`", pageSlug, b.id)
	if strings.TrimSpace(b.title) == "" || utf8.RuneCountInString(b.title) > 120 {
		return nil, fmt.Errorf("%s: title must be 1 to 120 characters.", where)
	}
	if b.descriptionSet && (strings.TrimSpace(b.description) == "" || utf8.RuneCountInString(b.description) > 240) {
		return nil, fmt.Errorf("%s: Description(..) must be 1 to 240 characters.", where)
	}
	if b.submitLabelSet && (strings.TrimSpace(b.submitLabel) == "" || utf8.RuneCountInString(b.submitLabel) > 60) {
		return nil, fmt.Errorf("%s: SubmitLabel(..) must be 1 to 60 characters.", where)
	}
	if b.save != nil && b.canSave == nil {
		return nil, fmt.Errorf("%s: Save(..) configured without CanSave(..). Every writable PageForm must declare its authorization policy explicitly.", where)
	}
	if b.formFn == nil {
		return nil, fmt.Errorf("%s: missing Form(..). Configure fields via .Form(func(f *Form) *Form { .. }).", where)
	}
	rawForm := b.formFn(NewForm())
	if rawForm == nil {
		return nil, fmt.Errorf("%s: Form(..) returned nil.", where)
	}
	compiled, err := compileForm(rawForm, resolver{where: where})
	if err != nil {
		return nil, err
	}
	if err := checkForm(where, compiled, nil, "", userType, true); err != nil {
		return nil, err
	}
	if err := checkPageFormFields(where, compiled.fields, models); err != nil {
		return nil, err
	}
	var runSave func(ctx PageFormContext[U], input any) (ActionOutcome, error)
	if b.save != nil {
		saveFn := b.save
		runSave = func(ctx PageFormContext[U], input any) (ActionOutcome, error) {
			var decoded In
			if ptr, ok := input.(*In); ok && ptr != nil {
				decoded = *ptr
			}
			return saveFn(ctx, decoded)
		}
	}
	return &compiledPageForm[U]{
		id:          b.id,
		title:       b.title,
		description: b.description,
		submitLabel: b.submitLabel,
		canSave:     b.canSave,
		hasSave:     b.save != nil,
		form:        compiled,
		fill:        b.fill,
		newInput:    func() any { return new(In) },
		runSave:     runSave,
	}, nil
}

func checkPageFormFields(where string, fields []compiledField, models map[reflect.Type]bool) error {
	for _, f := range fields {
		if f.upload != nil {
			return fmt.Errorf("%s: field `%s` is a `NewFileUpload`, which is only supported on resource forms.", where, f.name)
		}
		if f.manyToMany != "" {
			return fmt.Errorf("%s: field `%s` uses `NewMultiSelectRelation`, which requires a resource join table.", where, f.name)
		}
		if commands.SensitiveReason(f.name, false, false, false) == commands.ReasonCredential {
			return fmt.Errorf("%s: field `%s` is blocked because it is sensitive (credential).", where, f.name)
		}
		if f.relation != nil && !models[f.relation.target.Type] {
			return fmt.Errorf("%s: field `%s` uses a relationship to `%s`, but the panel has no resource for `%s`.", where, f.name, f.relation.target.Type, f.relation.target.Type)
		}
		if f.repeater != nil {
			if err := checkPageFormFields(fmt.Sprintf("%s repeater `%s`", where, f.name), f.repeater.fields, models); err != nil {
				return err
			}
		}
	}
	return nil
}
