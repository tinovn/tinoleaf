package tinoleaf

import (
	"context"
	"reflect"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/schema"
)

// Resource declares the admin pages of model M for users of type U: list, create, edit and delete, each
// guarded by the resource's policies. Every policy is required and nothing is allowed by default: a nil
// policy stops the application at startup.
//
// Records are always read through Query, so a record outside it is answered 404 as if it did not exist;
// permissions are checked before any input is validated, so a user without permission gets 403, never
// 422.
type Resource[M any, U auth.Authenticatable] struct {
	// Slug is the URL segment of the resource (lower-case letters, digits and hyphens), e.g. "products".
	Slug string
	// Icon is the menu icon.
	Icon schema.Icon
	// Label is the singular name ("sản phẩm"); PluralLabel names the list ("Sản phẩm").
	Label       string
	PluralLabel string

	// Table declares the list page. p is a prototype to take field pointers from: NewTextColumn(&p.Name).
	Table func(p *M) *Table
	// Form declares the create and edit pages; p as in Table.
	Form func(p *M) *Form
	// Infolist declares the read-only record view page; p as in Table. Nil: no view page.
	Infolist func(p *M) *Infolist
	// GlobalSearchColumns returns pointers to string fields of the prototype model p (such as &p.Code,
	// &p.CustomerName) searched by panel-wide global search (⌘K). Nil or empty: excluded from global search.
	GlobalSearchColumns func(p *M) []any
	// GlobalSearchSubtitle returns an optional secondary line shown under the record title in global
	// search results. Nil or returning "" omits the subtitle.
	GlobalSearchSubtitle func(record *M) string

	// Query returns the records user may see. Required.
	Query func(ctx context.Context, user *U) *model.Builder[M]

	// CanViewAny allows listing the resource (its menu item, list page, rows and options).
	CanViewAny auth.Ability[U]
	// CanView allows opening one record.
	CanView func(record *M) auth.Ability[U]
	// CanCreate allows creating records.
	CanCreate auth.Ability[U]
	// CanUpdate allows changing one record.
	CanUpdate func(record *M) auth.Ability[U]
	// CanDelete allows deleting one record.
	CanDelete func(record *M) auth.Ability[U]

	// SoftDelete returns the pointer to the model's nullable deletion timestamp field (such as &p.DeletedAt)
	// to enable soft deletes and the trash filter. Nil: records are hard-deleted.
	SoftDelete func(p *M) **time.Time
	// CanRestore allows restoring one soft-deleted record from the trash. Nil: always denied.
	CanRestore func(record *M) auth.Ability[U]
	// CanForceDelete allows permanently deleting one record. Nil: always denied.
	CanForceDelete func(record *M) auth.Ability[U]

	// Create stores a new record from validated input; build it with CreateWith. Nil: the resource has no
	// create page.
	Create Creator[M, U]
	// Update changes a record from validated input; build it with UpdateWith. Nil: no edit page.
	Update Updater[M, U]
	// Delete removes a record; nil deletes it with model.Delete (hooks and events run).
	Delete func(ctx context.Context, user *U, record *M) error

	// HeaderActions declares custom single-record actions shown in the header of view and edit pages.
	HeaderActions []RecordAction[M, U]

	// NavigationBadge returns a number shown beside the menu item, such as orders waiting; nil for none.
	NavigationBadge func(ctx context.Context, user *U) (int64, error)

	// HiddenInNavigation omits the resource from the sidebar menu (and skips NavigationBadge).
	// Routes, pages, permissions, global search, and relation targets stay active.
	HiddenInNavigation bool

	// ConflictCheck enables optimistic concurrency checks (HTTP 409 RecordConflictError) on form
	// updates, inline cell edits, single-record custom actions, and has_many child updates targeting
	// this resource. Default: false (off).
	ConflictCheck bool

	// CreateAnother enables the "Save and add another" button on the create page when CanCreate holds.
	// Default: false.
	CreateAnother bool

	// Relations declares related-records managers (has_many and belongs_to_many) shown below the edit
	// and view pages of this resource.
	Relations []RelationOf[M, U]

	// ListKPIs declares an optional fixed business KPI strip (1..=6 tiles) and collapsed detail charts
	// (0..=2) shown above the list table (schema/v1 1.20). Nil: disabled.
	ListKPIs func() *ListKPIs[U]
}

// Creator stores a record from the input of a create request. Build it with CreateWith.
type Creator[M any, U any] interface {
	newInput() any
	create(ctx context.Context, user *U, input any) (*M, error)
}

// Updater changes a record from the input of an update request. Build it with UpdateWith.
type Updater[M any, U any] interface {
	newInput() any
	update(ctx context.Context, user *U, record *M, input any) error
}

// CreateWith returns the Creator that validates the request into In (its Rules method, as
// web.Request.ValidateInto does) and calls create with it. Tinoleaf calls it only after CanCreate allowed
// the user, inside a transaction, and checks the stored record is still in Query.
func CreateWith[In any, M any, U any](create func(ctx context.Context, user *U, input In) (*M, error)) Creator[M, U] {
	return creator[In, M, U]{fn: create}
}

// UpdateWith returns the Updater that validates the request into In and calls update with it, after
// CanUpdate allowed the user for that record. Fields of In that the request leaves out keep their value
// when they are validation.Sometimes.
func UpdateWith[In any, M any, U any](update func(ctx context.Context, user *U, record *M, input In) error) Updater[M, U] {
	return updater[In, M, U]{fn: update}
}

type creator[In any, M any, U any] struct {
	fn func(ctx context.Context, user *U, input In) (*M, error)
}

func (c creator[In, M, U]) newInput() any { return new(In) }

func (c creator[In, M, U]) create(ctx context.Context, user *U, input any) (*M, error) {
	return c.fn(ctx, user, *input.(*In))
}

type updater[In any, M any, U any] struct {
	fn func(ctx context.Context, user *U, record *M, input In) error
}

func (u updater[In, M, U]) newInput() any { return new(In) }

func (u updater[In, M, U]) update(ctx context.Context, user *U, record *M, input any) error {
	return u.fn(ctx, user, record, *input.(*In))
}

// ResourceOf is a resource of any model for users of type U, as Panel.Resource takes it. Only *Resource
// implements it.
type ResourceOf[U auth.Authenticatable] interface {
	compile(p *Panel[U]) (resourceRuntime[U], error)
	modelType() reflect.Type
	slug() string
}

func (r *Resource[M, U]) modelType() reflect.Type { return reflect.TypeFor[M]() }
func (r *Resource[M, U]) slug() string            { return r.Slug }
