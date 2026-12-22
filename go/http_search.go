package tinoleaf

import (
	"fmt"
	"net/url"
	"reflect"
	"strings"
	"time"
	"unicode/utf8"

	"go.laravel.com/auth"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// _search: panel-wide search (schema/v1/http-contract.md §4, §5). Only resources that declare
// GlobalSearchColumns and that the user may list take part; each is searched through Query(user) without
// the trash, at most searchPerResource records each and searchMaxHits in all. Every href leads to a page
// the user may open: the view page, else the edit page, else the list filtered by the same words.
const (
	searchPerResource = 5
	// searchMaxHits is the schema's maxItems.
	searchMaxHits = 20
)

// searchLimit counts searches of one user: typing sends one request per pause, so 60 a minute is generous
// for a person.
var searchLimit = rate.Per(60, time.Minute)

func (p *Panel[U]) globalSearch(r *web.Request) *web.Response {
	user := auth.User[U](r)
	if _, err := rate.Attempt(r, fmt.Sprintf("tinoleaf:%s:search:%s", p.id, (*user).AuthIdentifier()), searchLimit); err != nil {
		return web.Fail(err)
	}
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if utf8.RuneCountInString(q) > maxQueryChars {
		return web.Fail(&web.InputError{Fields: validation.Errors{{Field: "q", Messages: []string{textSearchTooLong.in(p.locale)}}}})
	}
	hits := []schema.GlobalSearchHit{}
	if q == "" {
		return web.JSON(schema.GlobalSearchResponse{Hits: hits})
	}
	for _, res := range p.runtime {
		if len(hits) >= searchMaxHits {
			break
		}
		if len(res.meta().globalSearchColumns) == 0 {
			continue
		}
		ok, err := res.canViewAny(r, user)
		if err != nil {
			return web.Fail(err)
		}
		if !ok {
			continue
		}
		found, err := res.globalSearch(r, p.path, user, q)
		if err != nil {
			return web.Fail(err)
		}
		hits = append(hits, found...)
	}
	if len(hits) > searchMaxHits {
		hits = hits[:searchMaxHits]
	}
	return web.JSON(schema.GlobalSearchResponse{Hits: hits})
}

// globalSearch is the records matching q on the resource's globally searchable columns, as hits.
func (c *compiledResource[M, U]) globalSearch(r *web.Request, path string, user *U, q string) ([]schema.GlobalSearchHit, error) {
	names := c.m.globalSearchColumnNames()
	table := c.m.model.Table
	builder, err := search(r, c.query(r, user, scopeLive), table, names, q)
	if err != nil {
		return nil, err
	}
	records, err := builder.OrderBy(table + "." + names[0]).Limit(searchPerResource).Get(r)
	if err != nil {
		return nil, err
	}
	var maskedCols []compiledColumn
	for _, col := range c.m.table.columns {
		if col.relation == nil && col.mask.enabled() {
			maskedCols = append(maskedCols, col)
		}
	}
	hits := make([]schema.GlobalSearchHit, len(records))
	for i := range records {
		record := &records[i]
		elem := reflect.ValueOf(record).Elem()
		key := keyText(elem.FieldByIndex(c.m.model.Key.Index))
		viewable, err := allowed(r, user, c.def.CanView(record))
		if err != nil {
			return nil, err
		}
		updatable := false
		if viewable && c.m.infolist == nil && c.m.form != nil && c.m.updates {
			if updatable, err = allowed(r, user, c.def.CanUpdate(record)); err != nil {
				return nil, err
			}
		}
		var href string
		switch {
		case viewable && c.m.infolist != nil:
			href = fmt.Sprintf("%s/%s/%s", path, c.m.slug, url.PathEscape(key))
		case updatable:
			href = fmt.Sprintf("%s/%s/%s/edit", path, c.m.slug, url.PathEscape(key))
		default:
			href = fmt.Sprintf("%s/%s?q=%s", path, c.m.slug, strings.ReplaceAll(url.QueryEscape(q), "+", "%20"))
		}
		hitTitle := c.title(record)
		hitSubtitle := ""
		if c.def.GlobalSearchSubtitle != nil {
			hitSubtitle = c.def.GlobalSearchSubtitle(record)
		}
		for _, mc := range maskedCols {
			sc := cell(elem.FieldByIndex(mc.source.Index))
			if sc.IsNull() {
				continue
			}
			raw := scalarText(sc)
			if raw == "" {
				continue
			}
			masked := mc.mask.apply(raw)
			if strings.Contains(hitTitle, raw) {
				hitTitle = strings.ReplaceAll(hitTitle, raw, masked)
			}
			if hitSubtitle != "" && strings.Contains(hitSubtitle, raw) {
				hitSubtitle = strings.ReplaceAll(hitSubtitle, raw, masked)
			}
		}
		hits[i] = schema.GlobalSearchHit{
			Resource:      c.m.slug,
			ResourceLabel: c.m.pluralLabel,
			Icon:          c.m.icon,
			Key:           key,
			Title:         hitTitle,
			Subtitle:      hitSubtitle,
			Href:          href,
		}
	}
	return hits, nil
}

// searchBar is the search bar of every page, when at least one resource the user may list is searched
// panel-wide.
func (p *Panel[U]) searchBar(r *web.Request, user *U) (*schema.GlobalSearchConfig, error) {
	for _, res := range p.runtime {
		if len(res.meta().globalSearchColumns) == 0 {
			continue
		}
		ok, err := res.canViewAny(r, user)
		if err != nil {
			return nil, err
		}
		if ok {
			return &schema.GlobalSearchConfig{Placeholder: p.globalSearchPlaceholderText()}, nil
		}
	}
	return nil, nil
}
