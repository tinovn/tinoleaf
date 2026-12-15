package tinoleaf_test

import (
	"context"
	"strconv"
	"testing"

	"go.laravel.com/auth"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

func TestSchemaPageEmitsFilteredCustomActions(t *testing.T) {
	publish := tinoleaf.NewAction[Category, User]("publish", "Công bố").
		Icon(tinoschema.IconCheck).
		Color(tinoschema.ColorSuccess).
		Confirm("Công bố danh mục?", "Danh mục sẽ hiện trên cửa hàng.").
		CanRun(func(c *Category) auth.Ability[User] {
			return func(ctx context.Context, u *User) error {
				if err := isAdmin(ctx, u); err != nil {
					return err
				}
				return auth.Allow(c.Name != "Đã công bố")
			}
		}).
		Handle(func(_ tinoleaf.ActionContext[User], c *Category) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("Đã công bố " + c.Name), nil
		})

	archive := tinoleaf.NewAction[Category, User]("archive", "Lưu trữ").
		Color(tinoschema.ColorDanger).
		CanRun(func(*Category) auth.Ability[User] { return isAdmin }).
		Handle(func(_ tinoleaf.ActionContext[User], c *Category) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionWarning("Đã lưu trữ " + c.Name), nil
		})

	syncHeader := tinoleaf.NewHeaderAction[User]("sync-catalog", "Đồng bộ danh mục").
		Icon(tinoschema.IconBolt).
		Color(tinoschema.ColorInfo).
		CanRun(isAdmin).
		Handle(func(tinoleaf.ActionContext[User]) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionInfo("Đã đồng bộ"), nil
		})

	bulkPublish := tinoleaf.NewBulkAction[Category, User]("bulk-publish", "Công bố đã chọn").
		CanRun(func(*Category) auth.Ability[User] { return isAdmin }).
		Handle(func(_ tinoleaf.ActionContext[User], _ []*Category) (tinoleaf.ActionOutcome, error) {
			return tinoleaf.ActionSuccess("Đã công bố"), nil
		})

	anyAdmin := func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
	res := &tinoleaf.Resource[Category, User]{
		Slug: "categories", Icon: tinoschema.IconTag, Label: "danh mục", PluralLabel: "Danh mục",
		Table: func(c *Category) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&c.Name).Label("Tên")).
				Action(publish).
				Action(archive).
				EditAction().
				BulkAction(bulkPublish).
				HeaderAction(syncHeader)
		},
		Form: func(c *Category) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&c.Name).Label("Tên").Required())
		},
		HeaderActions: []tinoleaf.RecordAction[Category, User]{publish, archive},
		Query: func(context.Context, *User) *model.Builder[Category] {
			return model.Query[Category]()
		},
		CanViewAny: anyAdmin,
		CanCreate:  isAdmin,
		CanView:    func(*Category) auth.Ability[User] { return anyAdmin },
		CanUpdate:  func(*Category) auth.Ability[User] { return isAdmin },
		CanDelete:  func(*Category) auth.Ability[User] { return isAdmin },
	}

	c := newApp(t, adminPanel().Resource(res))
	admin := makeUser(t, c, "admin@example.vn", true, false)
	staff := makeUser(t, c, staffEmail, true, false)

	draft := Category{Name: "Bánh nháp"}
	published := Category{Name: "Đã công bố"}
	if err := model.Create(c.Context(), &draft); err != nil {
		t.Fatal(err)
	}
	if err := model.Create(c.Context(), &published); err != nil {
		t.Fatal(err)
	}

	// Admin list page receives custom row actions, bulk actions, and filtered header actions.
	adminList := pageOf(t, c.ActingAs(admin).Get("/admin/_schema?page=categories").AssertOK().Body)
	if adminList.Table == nil || len(adminList.Table.HeaderActions) != 1 || adminList.Table.HeaderActions[0].Name != "sync-catalog" {
		t.Fatalf("admin list header_actions = %+v", adminList.Table)
	}

	// Staff cannot run sync-catalog: header_actions is omitted.
	staffList := pageOf(t, c.ActingAs(staff).Get("/admin/_schema?page=categories").AssertOK().Body)
	if staffList.Table == nil || len(staffList.Table.HeaderActions) != 0 {
		t.Fatalf("staff list header_actions = %+v, want empty", staffList.Table.HeaderActions)
	}

	draftID := strconv.FormatInt(draft.ID, 10)
	publishedID := strconv.FormatInt(published.ID, 10)

	// Edit page on draft: admin sees both publish and archive.
	editDraft := pageOf(t, c.ActingAs(admin).Get("/admin/_schema?page=categories/"+draftID+"/edit").AssertOK().Body)
	if len(editDraft.Actions) != 2 || editDraft.Actions[0].Name != "publish" || editDraft.Actions[1].Name != "archive" {
		t.Fatalf("edit draft actions = %+v", editDraft.Actions)
	}

	// Edit page on already-published category: publish is filtered out by CanRun.
	editPublished := pageOf(t, c.ActingAs(admin).Get("/admin/_schema?page=categories/"+publishedID+"/edit").AssertOK().Body)
	if len(editPublished.Actions) != 1 || editPublished.Actions[0].Name != "archive" {
		t.Fatalf("edit published actions = %+v", editPublished.Actions)
	}

	// Staff gets no page actions on edit page.
	staffEdit := pageOf(t, c.ActingAs(staff).Get("/admin/_schema?page=categories/"+draftID+"/edit").AssertOK().Body)
	if len(staffEdit.Actions) != 0 {
		t.Fatalf("staff edit actions = %+v, want empty", staffEdit.Actions)
	}
}
