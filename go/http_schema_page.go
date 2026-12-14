package tinoleaf

import (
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
	case len(segments) == 3 && segments[2] == "edit":
		res := p.findResource(segments[0])
		if res == nil {
			return web.Fail(errNotFound)
		}
		can, title, err := res.viewable(r, user, segments[1])
		if err != nil {
			return web.Fail(err)
		}
		m := res.meta()
		if m.form == nil {
			return web.Fail(errNotFound)
		}
		form := m.form.schema
		page.Page = schema.PageMeta{Kind: schema.PageKindEdit, Title: title, Resource: m.schemaMeta(),
			RecordKey: segments[1], Can: schema.Can{Update: can.Update && m.updates, Delete: can.Delete}}
		page.Form = &form
	default:
		return web.Fail(errNotFound)
	}
	nav, err := p.navigation(r, user)
	if err != nil {
		return web.Fail(err)
	}
	page.Navigation = nav
	return web.JSON(page)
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
