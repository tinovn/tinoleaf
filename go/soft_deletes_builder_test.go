package tinoleaf

import (
	"context"
	"slices"
	"strings"
	"testing"
	"time"

	"go.laravel.com/model"

	"github.com/tinovn/tinoleaf/go/schema"
)

type checkSoftProduct struct {
	ID        int64      `json:"id"`
	Name      string     `json:"name"`
	DeletedAt *time.Time `json:"deleted_at"`
}

func softProductResource(
	softDelete func(p *checkSoftProduct) **time.Time,
	buildTable func(p *checkSoftProduct) *Table,
) *Resource[checkSoftProduct, checkUser] {
	return &Resource[checkSoftProduct, checkUser]{
		Slug:        "soft-products",
		Icon:        schema.IconCube,
		Label:       "sản phẩm",
		PluralLabel: "Sản phẩm",
		Table:       buildTable,
		Form: func(p *checkSoftProduct) *Form {
			return NewForm().Field(NewTextInput(&p.Name).Required())
		},
		Query: func(context.Context, *checkUser) *model.Builder[checkSoftProduct] {
			return model.Query[checkSoftProduct]()
		},
		CanViewAny: allow,
		CanView:    allowRecord[checkSoftProduct],
		CanCreate:  allow,
		CanUpdate:  allowRecord[checkSoftProduct],
		CanDelete:  allowRecord[checkSoftProduct],
		SoftDelete: softDelete,
	}
}

func TestSoftDeleteBuildersCompileAndResolveColumn(t *testing.T) {
	r := softProductResource(
		func(p *checkSoftProduct) **time.Time { return &p.DeletedAt },
		func(p *checkSoftProduct) *Table {
			return NewTable().
				Column(NewTextColumn(&p.Name).Label("Sản phẩm")).
				EditAction().
				DeleteAction().
				RestoreAction().
				ForceDeleteAction().
				BulkDeleteAction().
				BulkRestoreAction().
				BulkForceDeleteAction()
		},
	)
	r.CanRestore = allowRecord[checkSoftProduct]
	r.CanForceDelete = allowRecord[checkSoftProduct]

	p := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(r)
	rts, err := p.check()
	if err != nil {
		t.Fatalf("panel.check() error = %v", err)
	}
	m := rts[0].meta()
	if m.softDelete == nil || m.softDelete.Name != "deleted_at" {
		t.Fatalf("softDelete = %+v, want deleted_at", m.softDelete)
	}
	if !m.table.schema.SoftDeletes {
		t.Fatalf("table.schema.SoftDeletes = false, want true")
	}
	wantActions := []schema.RowAction{
		{Type: schema.RowActionEdit},
		{Type: schema.RowActionDelete},
		{Type: schema.RowActionRestore},
		{Type: schema.RowActionForceDelete},
	}
	if !slices.Equal(m.table.schema.Actions, wantActions) {
		t.Fatalf("actions = %+v, want %+v", m.table.schema.Actions, wantActions)
	}
	wantBulk := []schema.BulkAction{
		{Type: schema.BulkActionDelete},
		{Type: schema.BulkActionRestore},
		{Type: schema.BulkActionForceDelete},
	}
	if !slices.Equal(m.table.schema.BulkActions, wantBulk) {
		t.Fatalf("bulk_actions = %+v, want %+v", m.table.schema.BulkActions, wantBulk)
	}
}

func TestResourceSoftDeleteDefaultsAreNil(t *testing.T) {
	r := softProductResource(nil, func(p *checkSoftProduct) *Table {
		return NewTable().Column(NewTextColumn(&p.Name))
	})
	if r.SoftDelete != nil || r.CanRestore != nil || r.CanForceDelete != nil {
		t.Fatalf("expected SoftDelete, CanRestore, CanForceDelete to default to nil")
	}
	p := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(r)
	rts, err := p.check()
	if err != nil {
		t.Fatalf("panel.check() error = %v", err)
	}
	m := rts[0].meta()
	if m.softDelete != nil || m.table.schema.SoftDeletes {
		t.Fatalf("expected softDelete nil and SoftDeletes false, got %+v / %v", m.softDelete, m.table.schema.SoftDeletes)
	}
}

func TestPanelCheckRejectsSoftDeleteActionsWithoutSoftDelete(t *testing.T) {
	cases := []struct {
		name  string
		build func(p *checkSoftProduct) *Table
		want  string
	}{
		{
			name: "RestoreAction",
			build: func(p *checkSoftProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).RestoreAction()
			},
			want: "RestoreAction",
		},
		{
			name: "ForceDeleteAction",
			build: func(p *checkSoftProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).ForceDeleteAction()
			},
			want: "ForceDeleteAction",
		},
		{
			name: "BulkRestoreAction",
			build: func(p *checkSoftProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).BulkRestoreAction()
			},
			want: "BulkRestoreAction",
		},
		{
			name: "BulkForceDeleteAction",
			build: func(p *checkSoftProduct) *Table {
				return NewTable().Column(NewTextColumn(&p.Name)).BulkForceDeleteAction()
			},
			want: "BulkForceDeleteAction",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := softProductResource(nil, tc.build)
			_, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(r).check()
			if err == nil {
				t.Fatalf("expected error for %s without SoftDelete", tc.name)
			}
			msg := err.Error()
			if !strings.Contains(msg, tc.want) || !strings.Contains(msg, "SoftDelete") {
				t.Fatalf("error %q should mention %q and SoftDelete", msg, tc.want)
			}
		})
	}
}

func TestPanelCheckRejectsInvalidSoftDeletePointer(t *testing.T) {
	t.Run("nil pointer", func(t *testing.T) {
		r := softProductResource(
			func(*checkSoftProduct) **time.Time { return nil },
			func(p *checkSoftProduct) *Table { return NewTable().Column(NewTextColumn(&p.Name)) },
		)
		_, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(r).check()
		if err == nil || !strings.Contains(err.Error(), "SoftDelete returned nil") {
			t.Fatalf("err = %v, want nil-pointer error", err)
		}
	})

	t.Run("pointer outside prototype", func(t *testing.T) {
		var outside *time.Time
		r := softProductResource(
			func(*checkSoftProduct) **time.Time { return &outside },
			func(p *checkSoftProduct) *Table { return NewTable().Column(NewTextColumn(&p.Name)) },
		)
		_, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(r).check()
		if err == nil || !strings.Contains(err.Error(), "not a column field") {
			t.Fatalf("err = %v, want non-prototype field error", err)
		}
	})
}
