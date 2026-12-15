package tinoleaf_test

import (
	"context"
	json "encoding/json/v2"
	"slices"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type SoftProduct struct {
	ID        int64      `json:"id"`
	Name      string     `json:"name"`
	DeletedAt *time.Time `json:"deleted_at"`
	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
}

func (SoftProduct) TableName() string { return "products" }

func TestSchemaPageEmitsSoftDeletesFlagAndActions(t *testing.T) {
	softRes := &tinoleaf.Resource[SoftProduct, User]{
		Slug:        "soft-products",
		Icon:        tinoschema.IconCube,
		Label:       "sản phẩm",
		PluralLabel: "Sản phẩm",
		SoftDelete:  func(p *SoftProduct) **time.Time { return &p.DeletedAt },
		CanRestore:  func(*SoftProduct) auth.Ability[User] { return isAdmin },
		CanForceDelete: func(*SoftProduct) auth.Ability[User] {
			return isAdmin
		},
		Table: func(p *SoftProduct) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm")).
				EditAction().
				DeleteAction().
				RestoreAction().
				ForceDeleteAction().
				BulkDeleteAction().
				BulkRestoreAction().
				BulkForceDeleteAction()
		},
		Form: func(p *SoftProduct) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&p.Name).Label("Tên").Required())
		},
		Query: func(context.Context, *User) *model.Builder[SoftProduct] {
			return model.Query[SoftProduct]()
		},
		CanViewAny: isAdmin,
		CanView:    func(*SoftProduct) auth.Ability[User] { return isAdmin },
		CanCreate:  isAdmin,
		CanUpdate:  func(*SoftProduct) auth.Ability[User] { return isAdmin },
		CanDelete:  func(*SoftProduct) auth.Ability[User] { return isAdmin },
	}

	plainRes := &tinoleaf.Resource[Category, User]{
		Slug:        "categories",
		Icon:        tinoschema.IconTag,
		Label:       "danh mục",
		PluralLabel: "Danh mục",
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&c.Name).Label("Danh mục")).
				EditAction().
				DeleteAction()
		},
		Query: func(context.Context, *User) *model.Builder[Category] {
			return model.Query[Category]()
		},
		CanViewAny: isAdmin,
		CanView:    func(*Category) auth.Ability[User] { return isAdmin },
		CanCreate:  isAdmin,
		CanUpdate:  func(*Category) auth.Ability[User] { return isAdmin },
		CanDelete:  func(*Category) auth.Ability[User] { return isAdmin },
	}

	c := newApp(t, adminPanel().Resource(plainRes).Resource(softRes))
	admin := makeUser(t, c, "admin@example.vn", true, false)

	softBody := c.ActingAs(admin).Get("/admin/_schema?page=soft-products").AssertOK().Body
	softPage := pageOf(t, softBody)
	if softPage.Table == nil || !softPage.Table.SoftDeletes {
		t.Fatalf("soft-products table.soft_deletes = false, want true")
	}
	wantActions := []tinoschema.RowAction{
		{Type: tinoschema.RowActionEdit},
		{Type: tinoschema.RowActionDelete},
		{Type: tinoschema.RowActionRestore},
		{Type: tinoschema.RowActionForceDelete},
	}
	if !slices.Equal(softPage.Table.Actions, wantActions) {
		t.Fatalf("actions = %+v, want %+v", softPage.Table.Actions, wantActions)
	}
	wantBulk := []tinoschema.BulkAction{
		{Type: tinoschema.BulkActionDelete},
		{Type: tinoschema.BulkActionRestore},
		{Type: tinoschema.BulkActionForceDelete},
	}
	if !slices.Equal(softPage.Table.BulkActions, wantBulk) {
		t.Fatalf("bulk_actions = %+v, want %+v", softPage.Table.BulkActions, wantBulk)
	}

	plainBody := c.ActingAs(admin).Get("/admin/_schema?page=categories").AssertOK().Body
	plainPage := pageOf(t, plainBody)
	if plainPage.Table == nil || plainPage.Table.SoftDeletes {
		t.Fatalf("categories table.soft_deletes = true, want false")
	}
	var raw map[string]any
	if err := json.Unmarshal([]byte(plainBody), &raw); err != nil {
		t.Fatal(err)
	}
	tableObj, _ := raw["table"].(map[string]any)
	if _, exists := tableObj["soft_deletes"]; exists {
		t.Fatalf("plain resource must omit table.soft_deletes in JSON, got %v", tableObj["soft_deletes"])
	}
}
