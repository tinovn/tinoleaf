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
	segments := strings.Split(q.Page, "/")
	switch {
	case q.Page == "":
		page.Page = schema.PageMeta{Kind: schema.PageKindDashboard, Title: textDashboard.in(p.locale)}
		widgets, err := p.visibleWidgets(r, user)
		if err != nil {
			return web.Fail(err)
		}
		page.Widgets = widgets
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
			table := m.table.schema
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
		} else {
			if !canCreate || m.form == nil || !m.creates {
				return web.Fail(errForbidden)
			}
			form := m.form.schema
			page.Page = schema.PageMeta{Kind: schema.PageKindCreate, Title: textCreate.in(p.locale) + " " + m.label,
				Resource: m.schemaMeta(), Can: schema.Can{Create: true}}
			page.Form = &form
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
		if page.Relations, err = p.relationSchemas(r, user, m, parent, can.Update, true); err != nil {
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
		if page.Relations, err = p.relationSchemas(r, user, m, parent, can.Update, false); err != nil {
			return web.Fail(err)
		}
	default:
		return web.Fail(errNotFound)
	}
	nav, err := p.navigation(r, user)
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

func (m *resourceMeta) schemaMeta() *schema.ResourceMeta {
	return &schema.ResourceMeta{Slug: m.slug, Label: m.pluralLabel, SingularLabel: m.label}
}

// navigation is the dashboard, then each group with the resources the user may list; a group with none is
// left out. Badges are read on every call; a failing one is logged and left out, so it cannot break every
// page.
func (p *Panel[U]) navigation(r *web.Request, user *U) ([]schema.NavGroup, error) {
	groups := []schema.NavGroup{{Items: []schema.NavItem{{Label: textDashboard.in(p.locale), Page: "", Icon: schema.IconGauge}}}}
	current := &groups[0]
	pending := schema.NavGroup{}
	flush := func() {
		if len(pending.Items) > 0 {
			groups = append(groups, pending)
		}
	}
	inGroup := false
	for _, entry := range p.nav {
		if entry.resource == nil {
			if inGroup {
				flush()
			}
			pending, inGroup = schema.NavGroup{Label: entry.group, Items: []schema.NavItem{}}, true
			continue
		}
		res := p.findResource(entry.resource.slug())
		if res.meta().hiddenInNavigation {
			continue
		}
		ok, err := res.canViewAny(r, user)
		if err != nil {
			return nil, err
		}
		if !ok {
			continue
		}
		m := res.meta()
		item := schema.NavItem{Label: m.pluralLabel, Page: m.slug, Icon: m.icon}
		if n, err := res.badge(r, user); err != nil {
			slog.ErrorContext(r, "tinoleaf: navigation badge failed", "resource", m.slug, "error", err)
		} else if n != nil {
			b := int(*n)
			item.Badge = &b
		}
		if inGroup {
			pending.Items = append(pending.Items, item)
		} else {
			current.Items = append(current.Items, item)
		}
	}
	if inGroup {
		flush()
	}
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
