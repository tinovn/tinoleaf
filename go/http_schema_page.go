package tinoleaf

import (
	"context"
	"log/slog"
	"slices"
	"strings"

	"go.laravel.com/auth"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

type pageQuery struct {
	Page string `json:"page"`
}

// schemaPage answers GET {path}/_schema?page=<page id>: one page as schema v1, filtered by the user's
// permissions. What a user may not do is hidden here and refused again by every endpoint that reads or
// writes.
func (p *Panel[U]) schemaPage(r *web.Request) *web.Response {
	user := auth.User[U](r)
	var q pageQuery
	if err := r.QueryInto(&q); err != nil {
		return web.Fail(err)
	}
	page := schema.Page{Schema: SchemaVersion, Panel: p.info()}
	navCache := map[string]navItemResult{}
	segments := strings.Split(q.Page, "/")
	switch {
	case q.Page == "":
		page.Page = schema.PageMeta{Kind: schema.PageKindDashboard, Title: textDashboard.in(p.locale)}
		widgets, err := p.visibleWidgets(r, user)
		if err != nil {
			return web.Fail(err)
		}
		page.Widgets = widgets
		if p.dashboardPeriod != nil {
			page.Period = p.dashboardPeriod.schema(p.locale)
		}
	case q.Page == "profile" && p.profile != nil:
		page.Page = schema.PageMeta{Kind: schema.PageKindProfile, Title: textProfileTitle.in(p.locale)}
		profile, err := p.profileCapabilities(r, user)
		if err != nil {
			return web.Fail(err)
		}
		page.Profile = profile
	case len(segments) == 1 || len(segments) == 2 && segments[1] == "create":
		res := p.findResource(segments[0])
		if res == nil {
			if len(segments) == 1 {
				if cp := p.findCustomPage(segments[0]); cp != nil {
					if ok, err := cp.allows(r, user); err != nil || !ok {
						return web.Fail(forbiddenOr(err))
					}
					actions, blocks, err := cp.schemaContent(r, p, user)
					if err != nil {
						return web.Fail(err)
					}
					page.Page = schema.PageMeta{Kind: schema.PageKindCustom, Title: cp.title}
					page.Description = cp.description
					page.Actions = actions
					page.Blocks = blocks
					if page.Cluster, err = p.clusterNavForCustomPage(r, user, cp.slug, navCache); err != nil {
						return web.Fail(err)
					}
					break
				}
				if c := p.findCluster(segments[0]); c != nil {
					cn, _, err := p.buildClusterNav(r, user, *c, navCache)
					if err != nil {
						return web.Fail(err)
					}
					if cn == nil {
						return web.Fail(errNotFound)
					}
					page.Page = schema.PageMeta{Kind: schema.PageKindCluster, Title: c.label}
					page.Cluster = cn
					break
				}
			}
			return web.Fail(errNotFound)
		}
		if ok, err := res.canViewAny(r, user); err != nil || !ok {
			return web.Fail(forbiddenOr(err))
		}
		m := res.meta()
		canCreate, err := res.canCreate(r, user)
		if err != nil {
			return web.Fail(err)
		}
		if len(segments) == 1 {
			table, err := p.gateTableForUser(r, user, m.table, m.table.schema)
			if err != nil {
				return web.Fail(err)
			}
			table.Customizable = m.table.buildCustomizableSpec(p.tablePreferences)
			if m.table.savedViews && p.hasSavedViews() {
				canShare, err := p.canShareViews(r, user)
				if err != nil {
					return web.Fail(err)
				}
				table.SavedViews = &schema.SavedViewsCapability{CanShare: canShare}
			}
			headerActions, err := res.listHeaderActions(r, user)
			if err != nil {
				return web.Fail(err)
			}
			table.HeaderActions = headerActions
			if table.CSVExport, table.CSVImport, err = res.csvOffers(r, user); err != nil {
				return web.Fail(err)
			}
			page.Page = schema.PageMeta{Kind: schema.PageKindList, Title: m.pluralLabel, Resource: m.schemaMeta(), Can: schema.Can{
				Create: canCreate && m.form != nil && m.creates,
				Update: slices.Contains(table.Actions, schema.RowAction{Type: schema.RowActionEdit}),
				Delete: slices.Contains(table.Actions, schema.RowAction{Type: schema.RowActionDelete}) ||
					slices.Contains(table.BulkActions, schema.BulkAction{Type: schema.BulkActionDelete}),
			}}
			page.Table = &table
			if page.ListKPIs, err = res.listKPIsSpec(r, p, user, table); err != nil {
				return web.Fail(err)
			}
			if table.QuickView {
				page.Infolist = m.infolistSchema()
			}
		} else {
			if !canCreate || m.form == nil || !m.creates {
				return web.Fail(errForbidden)
			}
			form := m.form.schema
			if m.createAnother {
				form.CreateAnother = true
			}
			page.Page = schema.PageMeta{Kind: schema.PageKindCreate, Title: textCreate.in(p.locale) + " " + m.label,
				Resource: m.schemaMeta(), Can: schema.Can{Create: true}}
			page.Form = &form
		}
		if page.Cluster, err = p.clusterNavForResource(r, user, m.slug, navCache); err != nil {
			return web.Fail(err)
		}
	case len(segments) == 2:
		// {slug}/{key}: the view page, only for a resource that declares an infolist.
		res := p.findResource(segments[0])
		if res == nil {
			return web.Fail(errNotFound)
		}
		m := res.meta()
		infolist := m.infolistSchema()
		if infolist == nil {
			return web.Fail(errNotFound)
		}
		can, title, actions, parent, err := res.viewable(r, user, segments[1])
		if err != nil {
			return web.Fail(err)
		}
		page.Page = schema.PageMeta{Kind: schema.PageKindView, Title: title, Resource: m.schemaMeta(),
			RecordKey: segments[1], Can: schema.Can{Update: can.Update && m.updates, Delete: can.Delete}, Trashed: can.Trashed}
		page.Infolist = infolist
		// The page-header custom actions the user may run on this record, as on the edit page.
		page.Actions = actions
		if page.Relations, err = p.relationSchemas(r, user, m, parent, can.Update && !can.Trashed, true); err != nil {
			return web.Fail(err)
		}
		if page.Cluster, err = p.clusterNavForResource(r, user, m.slug, navCache); err != nil {
			return web.Fail(err)
		}
	case len(segments) == 3 && segments[2] == "edit":
		res := p.findResource(segments[0])
		if res == nil {
			return web.Fail(errNotFound)
		}
		can, title, pageActions, parent, err := res.viewable(r, user, segments[1])
		if err != nil {
			return web.Fail(err)
		}
		m := res.meta()
		if m.form == nil {
			return web.Fail(errNotFound)
		}
		// The edit page is for users who may change this record; the others open the view page.
		if !can.Update {
			return web.Fail(errForbidden)
		}
		form := m.form.schema
		page.Page = schema.PageMeta{Kind: schema.PageKindEdit, Title: title, Resource: m.schemaMeta(),
			RecordKey: segments[1], Can: schema.Can{Update: m.updates, Delete: can.Delete}, Trashed: can.Trashed}
		page.Form = &form
		page.Actions = pageActions
		if page.Relations, err = p.relationSchemas(r, user, m, parent, can.Update && !can.Trashed, false); err != nil {
			return web.Fail(err)
		}
		if page.Cluster, err = p.clusterNavForResource(r, user, m.slug, navCache); err != nil {
			return web.Fail(err)
		}
	default:
		return web.Fail(errNotFound)
	}
	nav, err := p.navigation(r, user, navCache)
	if err != nil {
		return web.Fail(err)
	}
	page.Navigation = nav
	if page.GlobalSearch, err = p.searchBar(r, user); err != nil {
		return web.Fail(err)
	}
	if page.Panels, err = p.panelLinks(r.Context(), user); err != nil {
		return web.Fail(err)
	}
	if p.databaseNotifications {
		unread, err := unreadCount(r, p.id, (*user).AuthIdentifier())
		if err != nil {
			return web.Fail(err)
		}
		page.Notifications = &schema.NotificationsConfig{UnreadCount: unread, PollSeconds: p.notificationsPollSeconds}
	}
	return web.JSON(page)
}

// panelLinks lists the panels of user type U that user may open, the current one marked, when there are at
// least two; none otherwise. A panel the user may not open is left out, so its existence is not shown.
// Panels of another user type sign in through their own guard and are not listed.
func (p *Panel[U]) panelLinks(ctx context.Context, user *U) ([]schema.PanelLink, error) {
	var links []schema.PanelLink
	for _, entry := range p.all {
		other, ok := entry.(*Panel[U])
		if !ok {
			continue
		}
		allowed, err := other.allows(ctx, user)
		if err != nil {
			return nil, err
		}
		if allowed {
			links = append(links, schema.PanelLink{ID: other.id, Name: other.brand, Path: other.path, Current: other == p})
		}
	}
	if len(links) < 2 {
		return nil, nil
	}
	return links, nil
}

func (p *Panel[U]) findResource(slug string) resourceRuntime[U] {
	for _, res := range p.runtime {
		if res.meta().slug == slug {
			return res
		}
	}
	return nil
}

// gateTableForUser returns tbl with Sortable, Searchable, and DefaultSort cleared on any belongs_to
// column whose target resource denies CanViewAny(ctx, user), cloning Columns before mutating.
func (p *Panel[U]) gateTableForUser(ctx context.Context, user *U, ct *compiledTable, tbl schema.Table) (schema.Table, error) {
	if ct == nil {
		return tbl, nil
	}
	var cloned []schema.Column
	for i, cc := range ct.columns {
		if cc.relation == nil || i >= len(tbl.Columns) {
			continue
		}
		target := p.resourceOf(cc.relation.target.Type)
		allowed := false
		if target != nil {
			var err error
			allowed, err = target.canViewAny(ctx, user)
			if err != nil {
				return tbl, err
			}
		}
		if allowed {
			continue
		}
		if cloned == nil {
			cloned = slices.Clone(tbl.Columns)
			tbl.Columns = cloned
		}
		if tc, ok := tbl.Columns[i].(schema.TextColumn); ok {
			tc.Sortable = false
			tc.Searchable = false
			tbl.Columns[i] = tc
		}
		if tbl.DefaultSort != nil && (tbl.DefaultSort.Column == cc.name || tbl.DefaultSort.Column == cc.source.Name) {
			tbl.DefaultSort = nil
		}
	}
	if len(ct.advancedFilters) > 0 {
		var allowedSpecs []schema.FilterFieldSpec
		for _, af := range ct.advancedFilters {
			if af.relation != nil {
				target := p.resourceOf(af.relation.target.Type)
				allowed := false
				if target != nil {
					var err error
					allowed, err = target.canViewAny(ctx, user)
					if err != nil {
						return tbl, err
					}
				}
				if !allowed {
					continue
				}
			}
			allowedSpecs = append(allowedSpecs, af.schema)
		}
		tbl.AdvancedFilters = allowedSpecs
	}
	return tbl, nil
}

func (m *resourceMeta) schemaMeta() *schema.ResourceMeta {
	return &schema.ResourceMeta{Slug: m.slug, Label: m.pluralLabel, SingularLabel: m.label}
}

func (p *Panel[U]) findCluster(slug string) *compiledCluster {
	for i := range p.clusters {
		if p.clusters[i].slug == slug {
			return &p.clusters[i]
		}
	}
	return nil
}

func (p *Panel[U]) findCustomPage(slug string) *compiledCustomPage[U] {
	for _, cp := range p.customPages {
		if cp.slug == slug {
			return cp
		}
	}
	return nil
}

// navItemResult caches one resource's navigation visibility and badge within a single _schema request,
// so pages inside a cluster do not evaluate CanViewAny or NavigationBadge twice.
type navItemResult struct {
	visible bool
	item    schema.NavItem
}

func (p *Panel[U]) evalResourceNavItem(r *web.Request, user *U, slug string, cache map[string]navItemResult) (navItemResult, error) {
	if cached, ok := cache[slug]; ok {
		return cached, nil
	}
	res := p.findResource(slug)
	if res == nil || res.meta().hiddenInNavigation {
		ev := navItemResult{}
		cache[slug] = ev
		return ev, nil
	}
	ok, err := res.canViewAny(r, user)
	if err != nil {
		return navItemResult{}, err
	}
	if !ok {
		ev := navItemResult{}
		cache[slug] = ev
		return ev, nil
	}
	m := res.meta()
	item := schema.NavItem{Label: m.pluralLabel, Page: m.slug, Icon: m.icon}
	if n, err := res.badge(r, user); err != nil {
		slog.ErrorContext(r, "tinoleaf: navigation badge failed", "resource", m.slug, "error", err)
	} else if n != nil {
		b := int(*n)
		item.Badge = &b
	}
	ev := navItemResult{visible: true, item: item}
	cache[slug] = ev
	return ev, nil
}

func (p *Panel[U]) evalCustomPageNavItem(r *web.Request, user *U, slug string, cache map[string]navItemResult) (navItemResult, error) {
	if cached, ok := cache[slug]; ok {
		return cached, nil
	}
	cp := p.findCustomPage(slug)
	if cp == nil || cp.hiddenInNavigation {
		ev := navItemResult{}
		cache[slug] = ev
		return ev, nil
	}
	ok, err := cp.allows(r, user)
	if err != nil {
		return navItemResult{}, err
	}
	if !ok {
		ev := navItemResult{}
		cache[slug] = ev
		return ev, nil
	}
	item := schema.NavItem{Label: cp.title, Page: cp.slug, Icon: cp.icon}
	if cp.navigationBadge != nil {
		if n, err := cp.navigationBadge(r, user); err != nil {
			slog.ErrorContext(r, "tinoleaf: navigation badge failed", "page", cp.slug, "error", err)
		} else if n > 0 {
			b := int(n)
			item.Badge = &b
		}
	}
	ev := navItemResult{visible: true, item: item}
	cache[slug] = ev
	return ev, nil
}

// buildClusterNav computes the visible secondary navigation and aggregated badge for one cluster.
// Sections with no visible resource or custom page are omitted; returns (nil, nil, nil) when nothing is visible.
func (p *Panel[U]) buildClusterNav(r *web.Request, user *U, c compiledCluster, cache map[string]navItemResult) (*schema.ClusterNav, *int, error) {
	var sections []schema.ClusterSection
	badgeSum := 0
	hasBadge := false
	for _, sec := range c.sections {
		var items []schema.NavItem
		for _, member := range sec.members {
			var ev navItemResult
			var err error
			if member.customPage {
				ev, err = p.evalCustomPageNavItem(r, user, member.slug, cache)
			} else {
				ev, err = p.evalResourceNavItem(r, user, member.slug, cache)
			}
			if err != nil {
				return nil, nil, err
			}
			if !ev.visible {
				continue
			}
			items = append(items, ev.item)
			if ev.item.Badge != nil {
				badgeSum += *ev.item.Badge
				hasBadge = true
			}
		}
		if len(items) > 0 {
			sections = append(sections, schema.ClusterSection{Label: sec.label, Items: items})
		}
	}
	if len(sections) == 0 {
		return nil, nil, nil
	}
	var badge *int
	if hasBadge {
		b := badgeSum
		badge = &b
	}
	return &schema.ClusterNav{
		Slug:     c.slug,
		Label:    c.label,
		Icon:     c.icon,
		Sections: sections,
	}, badge, nil
}

func (p *Panel[U]) clusterNavForResource(r *web.Request, user *U, resourceSlug string, cache map[string]navItemResult) (*schema.ClusterNav, error) {
	idx, ok := p.resourceCluster[resourceSlug]
	if !ok {
		return nil, nil
	}
	cn, _, err := p.buildClusterNav(r, user, p.clusters[idx], cache)
	return cn, err
}

func (p *Panel[U]) clusterNavForCustomPage(r *web.Request, user *U, pageSlug string, cache map[string]navItemResult) (*schema.ClusterNav, error) {
	idx, ok := p.customPageCluster[pageSlug]
	if !ok {
		return nil, nil
	}
	cn, _, err := p.buildClusterNav(r, user, p.clusters[idx], cache)
	return cn, err
}

// navigation is the dashboard, then each group or cluster in declaration order with the items the user
// may list; empty groups and clusters with no visible resource are left out. Badges are read on every
// call; a failing one is logged and left out, so it cannot break every page.
func (p *Panel[U]) navigation(r *web.Request, user *U, cache map[string]navItemResult) ([]schema.NavGroup, error) {
	groups := []schema.NavGroup{{Items: []schema.NavItem{{Label: textDashboard.in(p.locale), Page: "", Icon: schema.IconGauge}}}}
	pending := schema.NavGroup{}
	inGroup := false
	inCluster := false
	flush := func() {
		if inGroup && len(pending.Items) > 0 {
			groups = append(groups, pending)
		}
		pending = schema.NavGroup{}
		inGroup = false
	}
	for _, entry := range p.nav {
		switch entry.kind {
		case navEntryGroup:
			flush()
			inCluster = false
			pending = schema.NavGroup{Label: entry.label, Items: []schema.NavItem{}}
			inGroup = true
		case navEntryCluster:
			flush()
			inCluster = true
			c := p.findCluster(entry.clusterSlug)
			if c == nil {
				continue
			}
			cn, badge, err := p.buildClusterNav(r, user, *c, cache)
			if err != nil {
				return nil, err
			}
			if cn != nil {
				groups = append(groups, schema.NavGroup{
					Items: []schema.NavItem{{
						Label: c.label,
						Page:  c.slug,
						Icon:  c.icon,
						Badge: badge,
					}},
				})
			}
		case navEntryClusterSection:
			// Evaluated inside buildClusterNav.
		case navEntryResource:
			if inCluster || entry.resource == nil {
				// Resources in a cluster live inside Page.cluster, never directly in sidebar navigation.
				continue
			}
			ev, err := p.evalResourceNavItem(r, user, entry.resource.slug(), cache)
			if err != nil {
				return nil, err
			}
			if !ev.visible {
				continue
			}
			if inGroup {
				pending.Items = append(pending.Items, ev.item)
			} else {
				groups[0].Items = append(groups[0].Items, ev.item)
			}
		case navEntryCustomPage:
			if inCluster || entry.customPage == nil {
				// Custom pages in a cluster live inside Page.cluster, never directly in sidebar navigation.
				continue
			}
			ev, err := p.evalCustomPageNavItem(r, user, entry.customPage.slug, cache)
			if err != nil {
				return nil, err
			}
			if !ev.visible {
				continue
			}
			if inGroup {
				pending.Items = append(pending.Items, ev.item)
			} else {
				groups[0].Items = append(groups[0].Items, ev.item)
			}
		}
	}
	flush()
	return groups, nil
}

// rowsOf answers GET {path}/_rows/{resource}.
func (p *Panel[U]) rowsOf(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response { return res.rows(r, p, user) })
}

// withResource runs handle for the resource named in the path, 404 when there is none.
func (p *Panel[U]) withResource(r *web.Request, handle func(res resourceRuntime[U], user *U) *web.Response) *web.Response {
	res := p.findResource(r.PathValue("resource"))
	if res == nil {
		return web.Fail(errNotFound)
	}
	return handle(res, auth.User[U](r))
}

func (p *Panel[U]) storeIn(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response { return res.store(r, p, user) })
}

func (p *Panel[U]) recordOf(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response {
		return res.record(r, p, user, r.PathValue("key"))
	})
}

func (p *Panel[U]) infolistOf(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response {
		return res.infolistRecord(r, p, user, r.PathValue("key"))
	})
}

func (p *Panel[U]) updateIn(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response {
		return res.update(r, p, user, r.PathValue("key"))
	})
}

func (p *Panel[U]) updateCellIn(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response {
		return res.updateCell(r, p, user, r.PathValue("key"))
	})
}

func (p *Panel[U]) destroyIn(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response {
		return res.destroy(r, user, r.PathValue("key"))
	})
}

func (p *Panel[U]) reorderIn(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response {
		return res.reorder(r, p, user)
	})
}

// actionOn answers POST {path}/_action/{resource}/{action}: bulk_delete, the four trash actions, or a
// custom action.
func (p *Panel[U]) actionOn(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response {
		switch name := r.PathValue("action"); {
		case name == "bulk_delete":
			return res.bulkDelete(r, p, user)
		case isTrashAction(name):
			return res.trashAction(r, p, user, name)
		default:
			return res.customAction(r, p, user, name)
		}
	})
}

func (p *Panel[U]) optionsOf(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response {
		return res.options(r, p, user, r.PathValue("name"))
	})
}

func (p *Panel[U]) optionsPostOf(r *web.Request) *web.Response {
	return p.withResource(r, func(res resourceRuntime[U], user *U) *web.Response {
		return res.optionsPost(r, p, user, r.PathValue("field_path"))
	})
}
