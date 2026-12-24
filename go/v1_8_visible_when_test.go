package tinoleaf_test

import (
	"context"
	stdjson "encoding/json"
	json "encoding/json/v2"
	"math"
	"strconv"
	"strings"
	"testing"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/laraveltest"
	"go.laravel.com/model"
	"go.laravel.com/schema"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	tinoschema "github.com/tinovn/tinoleaf/go/schema"
)

type V18Item struct {
	ID           int64                        `json:"id"`
	Title        string                       `json:"title"`
	Kind         string                       `json:"kind"`
	QuestionType *string                      `json:"question_type"`
	OptionsNote  *string                      `json:"options_note"`
	HiddenNote   *string                      `json:"hidden_note"`
	ExtraNote    *string                      `json:"extra_note"`
	Status       string                       `json:"status"`
	Position     int32                        `json:"position"`
	OptionGroups *db.JSON[stdjson.RawMessage] `json:"option_groups"`
	DeletedAt    *time.Time                   `json:"deleted_at"`
	CreatedAt    time.Time                    `json:"created_at"`
	UpdatedAt    time.Time                    `json:"updated_at"`
}

func (V18Item) TableName() string { return "v18_items" }

type V18Group struct {
	ID        int64      `json:"id"`
	Name      string     `json:"name"`
	Position  int32      `json:"position"`
	DeletedAt *time.Time `json:"deleted_at"`
	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
	Tags      []V18Tag   `json:"tags,omitzero" model:"belongs_to_many"`
}

func (V18Group) TableName() string { return "v18_groups" }

type V18GroupItem struct {
	ID        int64                        `json:"id"`
	GroupID   int64                        `json:"group_id"`
	Title     string                       `json:"title"`
	Kind      string                       `json:"kind"`
	Note      *string                      `json:"note"`
	Position  int32                        `json:"position"`
	Items     *db.JSON[stdjson.RawMessage] `json:"items"`
	Stock     int32                        `json:"stock"`
	DeletedAt *time.Time                   `json:"deleted_at"`
	CreatedAt time.Time                    `json:"created_at"`
	UpdatedAt time.Time                    `json:"updated_at"`
}

func (V18GroupItem) TableName() string { return "v18_group_items" }

type V18Tag struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	Position  int32     `json:"position"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

func (V18Tag) TableName() string { return "v18_tags" }

func createV18Tables(ctx context.Context) error {
	if err := schema.Create(ctx, "v18_items", func(t *schema.Blueprint) {
		t.ID()
		t.String("title")
		t.String("kind").Default("question")
		t.String("question_type").Nullable()
		t.String("options_note").Nullable()
		t.String("hidden_note").Nullable()
		t.String("extra_note").Nullable()
		t.String("status").Default("active")
		t.Integer("position").Default(0)
		t.JSON("option_groups").Nullable()
		t.SoftDeletes()
		t.Timestamps()
	}); err != nil {
		return err
	}
	if err := schema.Create(ctx, "v18_groups", func(t *schema.Blueprint) {
		t.ID()
		t.String("name")
		t.Integer("position").Default(0)
		t.SoftDeletes()
		t.Timestamps()
	}); err != nil {
		return err
	}
	if err := schema.Create(ctx, "v18_group_items", func(t *schema.Blueprint) {
		t.ID()
		t.BigInteger("group_id")
		t.String("title")
		t.String("kind").Default("text")
		t.String("note").Nullable()
		t.Integer("position").Default(0)
		t.JSON("items").Nullable()
		t.Integer("stock").Default(1)
		t.SoftDeletes()
		t.Timestamps()
	}); err != nil {
		return err
	}
	if err := schema.Create(ctx, "v18_tags", func(t *schema.Blueprint) {
		t.ID()
		t.String("name")
		t.Integer("position").Default(0)
		t.Timestamps()
	}); err != nil {
		return err
	}
	return schema.Create(ctx, "v18_group_v18_tag", func(t *schema.Blueprint) {
		t.BigInteger("v18_group_id")
		t.BigInteger("v18_tag_id")
	})
}

type v18ItemCreateInput struct {
	Title        string              `json:"title"`
	Kind         string              `json:"kind"`
	QuestionType *string             `json:"question_type"`
	OptionsNote  *string             `json:"options_note"`
	HiddenNote   *string             `json:"hidden_note"`
	ExtraNote    *string             `json:"extra_note"`
	Status       string              `json:"status"`
	OptionGroups *stdjson.RawMessage `json:"option_groups"`
}

func (f *v18ItemCreateInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Title, rule.Required),
	)
}

type v18ItemUpdateInput struct {
	Title        validation.Sometimes[string]              `json:"title"`
	Kind         validation.Sometimes[string]              `json:"kind"`
	QuestionType validation.Sometimes[*string]             `json:"question_type"`
	OptionsNote  validation.Sometimes[*string]             `json:"options_note"`
	HiddenNote   validation.Sometimes[*string]             `json:"hidden_note"`
	ExtraNote    validation.Sometimes[*string]             `json:"extra_note"`
	Status       validation.Sometimes[string]              `json:"status"`
	OptionGroups validation.Sometimes[*stdjson.RawMessage] `json:"option_groups"`
}

func (f *v18ItemUpdateInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Title, rule.Required),
	)
}

func toRawJSON(raw *stdjson.RawMessage) *db.JSON[stdjson.RawMessage] {
	if raw == nil || len(*raw) == 0 || string(*raw) == "null" {
		return nil
	}
	v := db.NewJSON(*raw)
	return &v
}

type v18DialogInput struct {
	Mode       string  `json:"mode"`
	ReasonNote *string `json:"reason_note"`
	LockedTag  *string `json:"locked_tag"`
}

func TestV18VisibleWhenChainCreateUpdateAndActionDialog(t *testing.T) {
	var capturedDialog v18DialogInput

	res := &tinoleaf.Resource[V18Item, User]{
		Slug:        "v18-items",
		Label:       "mục",
		PluralLabel: "Mục",
		Query:       func(context.Context, *User) *model.Builder[V18Item] { return model.Query[V18Item]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanUpdate: func(*V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		CanDelete: func(*V18Item) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		Table: func(m *V18Item) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&m.Title)).
				EditAction().
				Action(
					tinoleaf.NewActionWithInput[v18DialogInput, V18Item, User]("review", "Duyệt").
						CanRun(func(*V18Item) auth.Ability[User] { return func(context.Context, *User) error { return nil } }).
						Field(
							tinoleaf.NewInputSelect("mode", "Chế độ").
								Option("auto", "Tự động").
								Option("manual", "Thủ công").
								Default("auto"),
						).
						Field(
							tinoleaf.NewInputText("reason_note", "Ghi chú").
								VisibleWhen(tinoleaf.WhenUntypedEq("mode", "manual")),
						).
						Field(
							tinoleaf.NewInputText("locked_tag", "Nhãn khoá").
								Default("default-tag").
								DisabledWhen(tinoleaf.WhenUntypedEq("mode", "auto")),
						).
						Handle(func(_ tinoleaf.ActionContext[User], _ *V18Item, in v18DialogInput) (tinoleaf.ActionOutcome, error) {
							capturedDialog = in
							return tinoleaf.ActionSuccess("Xong"), nil
						}),
				)
		},
		Form: func(m *V18Item) *tinoleaf.Form {
			// Chain: kind -> question_type -> options_note; plus extra_note disabled_when question_type is blank.
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&m.Title).Required()).
				Field(
					tinoleaf.NewSelect(&m.Kind).
						Option("section", "Section").
						Option("question", "Question").
						Default("question"),
				).
				Field(
					tinoleaf.NewSelect(&m.QuestionType).
						Option("choice", "Choice").
						Option("text", "Text").
						Default("choice").
						VisibleWhen(tinoleaf.WhenEq(&m.Kind, "question")),
				).
				Field(
					tinoleaf.NewTextInput(&m.OptionsNote).
						Default("opts-default").
						VisibleWhen(tinoleaf.WhenEq(&m.QuestionType, "choice")),
				).
				Field(
					tinoleaf.NewTextInput(&m.HiddenNote).
						VisibleWhen(tinoleaf.WhenEq(&m.Kind, "section")),
				).
				Field(
					tinoleaf.NewTextInput(&m.ExtraNote).
						Default("extra-default").
						DisabledWhen(tinoleaf.WhenBlank(&m.QuestionType)),
				)
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in v18ItemCreateInput) (*V18Item, error) {
			kind := in.Kind
			if kind == "" {
				kind = "question"
			}
			it := V18Item{
				Title:        in.Title,
				Kind:         kind,
				QuestionType: in.QuestionType,
				OptionsNote:  in.OptionsNote,
				HiddenNote:   in.HiddenNote,
				ExtraNote:    in.ExtraNote,
				Status:       "active",
			}
			return &it, model.Create(ctx, &it)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, it *V18Item, in v18ItemUpdateInput) error {
			return model.Update(ctx, it, db.Values{
				"title":         in.Title,
				"kind":          in.Kind,
				"question_type": in.QuestionType,
				"options_note":  in.OptionsNote,
				"hidden_note":   in.HiddenNote,
				"extra_note":    in.ExtraNote,
			})
		}),
	}

	c := newApp(t, adminPanel().Resource(res))
	makeUser(t, c, "admin@example.vn", true, false)
	signIn(t, c, "admin@example.vn", password)

	// 1. Create with kind = "section": question_type hides (uses default "choice" on create),
	//    AND because question_type is hidden it evaluates as null -> options_note ALSO hides (uses default "opts-default"),
	//    AND extra_note's disabled_when(blank(question_type)) triggers -> uses default "extra-default".
	//    hidden_note is visible (kind == section), so client's value is saved.
	created := c.PostJSON("/admin/_records/v18-items", map[string]any{
		"title":         "Sec 1",
		"kind":          "section",
		"question_type": "text",
		"options_note":  "client-hack-opts",
		"hidden_note":   "visible-sec-note",
		"extra_note":    "client-hack-extra",
	})
	created.AssertStatus(201)
	var saved tinoschema.Saved
	if err := json.Unmarshal([]byte(created.Body), &saved); err != nil {
		t.Fatal(err)
	}

	row, err := model.Query[V18Item]().Find(c.Context(), mustParseInt64(t, saved.Key))
	if err != nil {
		t.Fatal(err)
	}
	if row.QuestionType == nil || *row.QuestionType != "choice" {
		t.Fatalf("create hidden question_type with default: got %v, want \"choice\"", ptrStr(row.QuestionType))
	}
	if row.OptionsNote == nil || *row.OptionsNote != "opts-default" {
		t.Fatalf("create chain-hidden options_note with default: got %v, want \"opts-default\"", ptrStr(row.OptionsNote))
	}
	if row.ExtraNote == nil || *row.ExtraNote != "extra-default" {
		t.Fatalf("create disabled_when(blank(hidden)) extra_note: got %v, want \"extra-default\"", ptrStr(row.ExtraNote))
	}
	if row.HiddenNote == nil || *row.HiddenNote != "visible-sec-note" {
		t.Fatalf("create visible hidden_note: got %v, want \"visible-sec-note\"", ptrStr(row.HiddenNote))
	}

	// 2. Create with kind = "question" & question_type = "text": hidden_note has NO default -> stripped to nil!
	created2 := c.PostJSON("/admin/_records/v18-items", map[string]any{
		"title":         "Q 1",
		"kind":          "question",
		"question_type": "text",
		"options_note":  "should-use-default",
		"hidden_note":   "should-be-nil",
		"extra_note":    "editable-extra",
	})
	created2.AssertStatus(201)
	var saved2 tinoschema.Saved
	_ = json.Unmarshal([]byte(created2.Body), &saved2)
	row2, err := model.Query[V18Item]().Find(c.Context(), mustParseInt64(t, saved2.Key))
	if err != nil {
		t.Fatal(err)
	}
	if row2.HiddenNote != nil {
		t.Fatalf("create hidden field without default: got %q, want nil", *row2.HiddenNote)
	}
	if row2.OptionsNote == nil || *row2.OptionsNote != "opts-default" {
		t.Fatalf("create hidden options_note: got %v, want \"opts-default\"", ptrStr(row2.OptionsNote))
	}
	if row2.ExtraNote == nil || *row2.ExtraNote != "editable-extra" {
		t.Fatalf("create visible unlocked extra_note: got %v, want \"editable-extra\"", ptrStr(row2.ExtraNote))
	}

	// 3. Update row2: switch kind to "section", send forged question_type & options_note -> old values kept!
	//    First save choice + custom options_note on row2, then switch to section.
	c.PatchJSON("/admin/_records/v18-items/"+saved2.Key, map[string]any{
		"question_type": "choice",
		"options_note":  "saved-opts",
	}).AssertStatus(200)
	c.PatchJSON("/admin/_records/v18-items/"+saved2.Key, map[string]any{
		"kind":          "section",
		"question_type": "text",
		"options_note":  "forged-opts",
		"extra_note":    "forged-extra",
	}).AssertStatus(200)

	row2After, err := model.Query[V18Item]().Find(c.Context(), mustParseInt64(t, saved2.Key))
	if err != nil {
		t.Fatal(err)
	}
	if row2After.QuestionType == nil || *row2After.QuestionType != "choice" {
		t.Fatalf("update hidden question_type must keep stored \"choice\", got %v", ptrStr(row2After.QuestionType))
	}
	if row2After.OptionsNote == nil || *row2After.OptionsNote != "saved-opts" {
		t.Fatalf("update chain-hidden options_note must keep stored \"saved-opts\", got %v", ptrStr(row2After.OptionsNote))
	}
	if row2After.ExtraNote == nil || *row2After.ExtraNote != "editable-extra" {
		t.Fatalf("update disabled_when(blank(hidden)) extra_note must keep stored \"editable-extra\", got %v", ptrStr(row2After.ExtraNote))
	}

	// 4. Action dialog with visible_when & disabled_when (WhenUntyped*):
	//    mode = "auto" -> reason_note hidden (no default -> nil), locked_tag disabled (default -> "default-tag").
	actRes := c.PostJSON("/admin/_action/v18-items/review", map[string]any{
		"key": saved2.Key,
		"data": map[string]any{
			"mode":        "auto",
			"reason_note": "forged-hidden",
			"locked_tag":  "forged-locked",
		},
	})
	actRes.AssertStatus(200)
	if capturedDialog.ReasonNote != nil {
		t.Fatalf("action dialog hidden reason_note without default: got %q, want nil", *capturedDialog.ReasonNote)
	}
	if capturedDialog.LockedTag == nil || *capturedDialog.LockedTag != "default-tag" {
		t.Fatalf("action dialog locked_tag with default: got %v, want \"default-tag\"", ptrStr(capturedDialog.LockedTag))
	}

	//    mode = "manual" -> both reason_note and locked_tag are visible & editable!
	actRes2 := c.PostJSON("/admin/_action/v18-items/review", map[string]any{
		"key": saved2.Key,
		"data": map[string]any{
			"mode":        "manual",
			"reason_note": "approved manually",
			"locked_tag":  "custom-tag",
		},
	})
	actRes2.AssertStatus(200)
	if capturedDialog.ReasonNote == nil || *capturedDialog.ReasonNote != "approved manually" {
		t.Fatalf("action dialog visible reason_note: got %v, want \"approved manually\"", ptrStr(capturedDialog.ReasonNote))
	}
	if capturedDialog.LockedTag == nil || *capturedDialog.LockedTag != "custom-tag" {
		t.Fatalf("action dialog unlocked locked_tag: got %v, want \"custom-tag\"", ptrStr(capturedDialog.LockedTag))
	}
}

func TestV18RelationManagerFormVisibleAndDisabledWhen(t *testing.T) {
	type childCreateIn struct {
		Title string  `json:"title"`
		Kind  string  `json:"kind"`
		Note  *string `json:"note"`
	}
	type childUpdateIn struct {
		Title validation.Sometimes[string]  `json:"title"`
		Kind  validation.Sometimes[string]  `json:"kind"`
		Note  validation.Sometimes[*string] `json:"note"`
	}

	childRes := &tinoleaf.Resource[V18GroupItem, User]{
		Slug:        "v18-group-items",
		Label:       "mục con",
		PluralLabel: "Mục con",
		Query:       func(context.Context, *User) *model.Builder[V18GroupItem] { return model.Query[V18GroupItem]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18GroupItem) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanUpdate: func(*V18GroupItem) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		CanDelete: func(*V18GroupItem) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		Table: func(m *V18GroupItem) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.Title))
		},
		Form: func(m *V18GroupItem) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&m.Title).Required())
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *User, in childCreateIn) (*V18GroupItem, error) {
			it := V18GroupItem{Title: in.Title, Kind: in.Kind, Note: in.Note}
			return &it, model.Create(ctx, &it)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *User, it *V18GroupItem, in childUpdateIn) error {
			return model.Update(ctx, it, db.Values{
				"title": in.Title,
				"kind":  in.Kind,
				"note":  in.Note,
			})
		}),
	}
	parentRes := &tinoleaf.Resource[V18Group, User]{
		Slug:        "v18-groups",
		Label:       "nhóm",
		PluralLabel: "Nhóm",
		Query:       func(context.Context, *User) *model.Builder[V18Group] { return model.Query[V18Group]() },
		CanViewAny:  func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanView:     func(*V18Group) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
		CanCreate:   func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) },
		CanUpdate: func(*V18Group) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		CanDelete: func(*V18Group) auth.Ability[User] {
			return func(_ context.Context, u *User) error { return auth.Allow(u.IsAdmin) }
		},
		Table: func(g *V18Group) *tinoleaf.Table {
			return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&g.Name)).EditAction()
		},
		Form: func(g *V18Group) *tinoleaf.Form {
			return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&g.Name).Required())
		},
		Relations: []tinoleaf.RelationOf[V18Group, User]{
			tinoleaf.NewHasMany[V18Group, V18GroupItem, User]("items", childRes, func(c *V18GroupItem) any { return &c.GroupID }).
				Title("Mục con").
				Form(func(c *V18GroupItem) *tinoleaf.Form {
					return tinoleaf.NewForm().
						Field(tinoleaf.NewTextInput(&c.Title).Required()).
						Field(tinoleaf.NewSelect(&c.Kind).Option("plain", "Plain").Option("note", "Note").Default("plain")).
						Field(tinoleaf.NewTextInput(&c.Note).Default("rel-default").VisibleWhen(tinoleaf.WhenEq(&c.Kind, "note")))
				}),
		},
	}

	c := newApp(t, adminPanel().Resource(parentRes).Resource(childRes))
	makeUser(t, c, "admin@example.vn", true, false)
	signIn(t, c, "admin@example.vn", password)

	grp := V18Group{Name: "Nhóm A"}
	if err := model.Create(c.Context(), &grp); err != nil {
		t.Fatal(err)
	}
	gid := strconv.FormatInt(grp.ID, 10)

	// Create child with kind = "plain" -> note hidden -> default "rel-default" saved (client's forged value ignored).
	res := c.PostJSON("/admin/_relations/v18-groups/"+gid+"/items/_records", map[string]any{
		"title": "Con 1",
		"kind":  "plain",
		"note":  "forged-note",
	})
	res.AssertStatus(201)
	var saved tinoschema.Saved
	_ = json.Unmarshal([]byte(res.Body), &saved)
	child, err := model.Query[V18GroupItem]().Find(c.Context(), mustParseInt64(t, saved.Key))
	if err != nil {
		t.Fatal(err)
	}
	if child.Note == nil || *child.Note != "rel-default" {
		t.Fatalf("relation create hidden note: got %v, want \"rel-default\"", ptrStr(child.Note))
	}

	// Update child: set kind = "note" and note = "kept-note", then hide again with forged note -> keeps "kept-note".
	c.PatchJSON("/admin/_relations/v18-groups/"+gid+"/items/_records/"+saved.Key, map[string]any{
		"kind": "note",
		"note": "kept-note",
	}).AssertStatus(200)
	c.PatchJSON("/admin/_relations/v18-groups/"+gid+"/items/_records/"+saved.Key, map[string]any{
		"kind": "plain",
		"note": "forged-update",
	}).AssertStatus(200)

	childAfter, err := model.Query[V18GroupItem]().Find(c.Context(), mustParseInt64(t, saved.Key))
	if err != nil {
		t.Fatal(err)
	}
	if childAfter.Note == nil || *childAfter.Note != "kept-note" {
		t.Fatalf("relation update hidden note must keep stored \"kept-note\", got %v", ptrStr(childAfter.Note))
	}
}

func TestV18VisibleWhenBootChecks(t *testing.T) {
	type bootModel struct {
		ID      int64
		A       string
		B       string
		C       string
		Flag    bool
		Count   int64
		Choices []string
	}
	baseRes := func(form func(*bootModel) *tinoleaf.Form) *tinoleaf.Panel[User] {
		r := &tinoleaf.Resource[bootModel, User]{
			Slug:        "boot-v18",
			Label:       "boot",
			PluralLabel: "Boots",
			Query:       func(context.Context, *User) *model.Builder[bootModel] { return model.Query[bootModel]() },
			CanViewAny:  func(context.Context, *User) error { return nil },
			CanView:     func(*bootModel) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			CanCreate:   func(context.Context, *User) error { return nil },
			CanUpdate:   func(*bootModel) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			CanDelete:   func(*bootModel) auth.Ability[User] { return func(context.Context, *User) error { return nil } },
			Table:       func(m *bootModel) *tinoleaf.Table { return tinoleaf.NewTable().Column(tinoleaf.NewTextColumn(&m.A)) },
			Form:        form,
		}
		return adminPanel().Resource(r)
	}

	cases := map[string]struct {
		form func(*bootModel) *tinoleaf.Form
		want string
	}{
		"self target": {
			form: func(m *bootModel) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&m.A).VisibleWhen(tinoleaf.WhenFilled(&m.A)))
			},
			want: "cannot target itself",
		},
		"missing target": {
			form: func(m *bootModel) *tinoleaf.Form {
				return tinoleaf.NewForm().Field(tinoleaf.NewTextInput(&m.A).VisibleWhen(tinoleaf.WhenFilled(&m.B)))
			},
			want: "not a field in this form",
		},
		"2-node cycle": {
			form: func(m *bootModel) *tinoleaf.Form {
				return tinoleaf.NewForm().
					Field(tinoleaf.NewTextInput(&m.A).VisibleWhen(tinoleaf.WhenFilled(&m.B))).
					Field(tinoleaf.NewTextInput(&m.B).VisibleWhen(tinoleaf.WhenFilled(&m.A)))
			},
			want: "cycle",
		},
		"3-node cycle": {
			form: func(m *bootModel) *tinoleaf.Form {
				return tinoleaf.NewForm().
					Field(tinoleaf.NewTextInput(&m.A).VisibleWhen(tinoleaf.WhenFilled(&m.B))).
					Field(tinoleaf.NewTextInput(&m.B).VisibleWhen(tinoleaf.WhenFilled(&m.C))).
					Field(tinoleaf.NewTextInput(&m.C).VisibleWhen(tinoleaf.WhenFilled(&m.A)))
			},
			want: "cycle",
		},
		"type mismatch bool vs string": {
			form: func(m *bootModel) *tinoleaf.Form {
				return tinoleaf.NewForm().
					Field(tinoleaf.NewToggle(&m.Flag)).
					Field(tinoleaf.NewTextInput(&m.A).VisibleWhen(tinoleaf.WhenEq(&m.Flag, "yes")))
			},
			want: "boolean",
		},
		"static option mismatch": {
			form: func(m *bootModel) *tinoleaf.Form {
				return tinoleaf.NewForm().
					Field(tinoleaf.NewSelect(&m.A).Option("on", "On")).
					Field(tinoleaf.NewTextInput(&m.B).VisibleWhen(tinoleaf.WhenEq(&m.A, "off")))
			},
			want: "not among its static options",
		},
		"non-finite float": {
			form: func(m *bootModel) *tinoleaf.Form {
				return tinoleaf.NewForm().
					Field(tinoleaf.NewNumberInput(&m.Count)).
					Field(tinoleaf.NewTextInput(&m.A).VisibleWhen(tinoleaf.WhenEq(&m.Count, math.NaN())))
			},
			want: "non-finite",
		},
		"empty in list": {
			form: func(m *bootModel) *tinoleaf.Form {
				return tinoleaf.NewForm().
					Field(tinoleaf.NewTextInput(&m.A)).
					Field(tinoleaf.NewTextInput(&m.B).VisibleWhen(tinoleaf.WhenIn[string, string](&m.A)))
			},
			want: "1 to 50 values",
		},
		"eq on multi-value target": {
			form: func(m *bootModel) *tinoleaf.Form {
				return tinoleaf.NewForm().
					Field(tinoleaf.NewTagsInput(&m.Choices)).
					Field(tinoleaf.NewTextInput(&m.A).VisibleWhen(tinoleaf.WhenEq(&m.Choices, "x")))
			},
			want: "not a single-value field",
		},
	}

	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			err := panelError(t, baseRes(tc.form))
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("got %v, want error containing %q", err, tc.want)
			}
		})
	}
}

func mustParseInt64(t *testing.T, s string) int64 {
	t.Helper()
	n, err := strconv.ParseInt(s, 10, 64)
	if err != nil {
		t.Fatalf("parse int64 %q: %v", s, err)
	}
	return n
}

func ptrStr(p *string) string {
	if p == nil {
		return "<nil>"
	}
	return *p
}

func signIn(t *testing.T, c *laraveltest.Client, email, pw string) {
	t.Helper()
	c.PostJSON("/admin/_login", loginBody(email, pw, false)).AssertNoContent()
}
