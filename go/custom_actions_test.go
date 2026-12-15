package tinoleaf

import (
	"context"
	"strings"
	"testing"
	"time"

	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/schema"
)

type otherActionUser struct {
	ID int64
}

func (u otherActionUser) AuthIdentifier() string    { return "1" }
func (u otherActionUser) AuthPassword() string      { return "" }
func (u otherActionUser) AuthRememberToken() string { return "" }

type actionCancelInput struct {
	Reason  string `json:"reason"`
	Restock bool   `json:"restock"`
}

func allowOther(context.Context, *otherActionUser) error { return nil }

func validRowAction() *Action[checkProduct, checkUser] {
	return NewAction[checkProduct, checkUser]("publish", "Đăng bán").
		Icon(schema.IconCheck).
		Color(schema.ColorSuccess).
		Confirm("Đăng bán sản phẩm?", "Sản phẩm sẽ hiện trên cửa hàng.").
		ConfirmLabel("Đăng ngay").
		CancelLabel("Đóng").
		CanRun(func(p *checkProduct) auth.Ability[checkUser] {
			return func(context.Context, *checkUser) error { return auth.Allow(p.Name != "Hidden") }
		}).
		Handle(func(ctx ActionContext[checkUser], p *checkProduct) (ActionOutcome, error) {
			return ActionSuccess("Đã đăng " + p.Name), nil
		})
}

func validInputAction() *InputAction[actionCancelInput, checkProduct, checkUser] {
	return NewActionWithInput[actionCancelInput, checkProduct, checkUser]("archive", "Lưu trữ").
		Icon(schema.IconWarning).
		Color(schema.ColorDanger).
		ConfirmReason("Lưu trữ sản phẩm", "Ghi rõ lý do lưu trữ.", 10).
		Field(NewInputTextarea("reason", "Lý do").Required().MaxLength(500).Rows(3)).
		Field(NewInputToggle("restock", "Hoàn tồn kho").Default(true)).
		Field(NewInputSelect("category_id", "Danh mục").Relationship(func(c *checkCategory) *string { return &c.Name }).Searchable()).
		CanRun(allowRecord[checkProduct]).
		Handle(func(ctx ActionContext[checkUser], p *checkProduct, in actionCancelInput) (ActionOutcome, error) {
			return ActionWarning("Đã lưu trữ " + p.Name).WithBody(in.Reason).WithRedirect("products"), nil
		})
}

func validHeaderAction() *HeaderAction[checkUser] {
	return NewHeaderAction[checkUser]("recalculate-stock", "Đồng bộ tồn kho").
		Icon(schema.IconBolt).
		Color(schema.ColorInfo).
		ConfirmTypeName("Đồng bộ tồn kho", "Tính lại toàn bộ tồn kho.").
		CanRun(allow).
		Handle(func(ctx ActionContext[checkUser]) (ActionOutcome, error) {
			return ActionInfo("Đã đồng bộ tồn kho"), nil
		})
}

func validBulkAction() *BulkAction[checkProduct, checkUser] {
	return NewBulkAction[checkProduct, checkUser]("mark-visible", "Hiện trên cửa hàng").
		Icon(schema.IconCheck).
		Color(schema.ColorSuccess).
		Confirm("Hiện các sản phẩm đã chọn?", "").
		CanRun(allowRecord[checkProduct]).
		Handle(func(ctx ActionContext[checkUser], items []*checkProduct) (ActionOutcome, error) {
			return ActionSuccess("Đã bật").WithBody(items[0].Name), nil
		})
}

func TestCustomActionBuildersCompileAndExecuteHooks(t *testing.T) {
	publish := validRowAction()
	archive := validInputAction()
	r := products(func(p *checkProduct) *Table {
		return NewTable().
			Column(col(&p.Name)).
			Action(publish).
			Action(archive).
			BulkAction(validBulkAction()).
			HeaderAction(validHeaderAction())
	})
	r.HeaderActions = []RecordAction[checkProduct, checkUser]{publish, archive}

	resList, err := panel().Resource(categories()).Resource(r).check()
	if err != nil {
		t.Fatalf("valid custom actions failed check: %v", err)
	}
	cr := resList[1].(*compiledResource[checkProduct, checkUser])

	// Schema fields populated cleanly.
	if len(cr.m.table.schema.Actions) != 2 || len(cr.m.table.schema.BulkActions) != 1 || len(cr.m.table.schema.HeaderActions) != 1 {
		t.Fatalf("unexpected table actions counts: row=%d bulk=%d header=%d",
			len(cr.m.table.schema.Actions), len(cr.m.table.schema.BulkActions), len(cr.m.table.schema.HeaderActions))
	}

	// Coordinator hooks: lookup, canRun, newInput, fields, and run.
	pub := cr.findRecordAction("publish")
	if pub == nil {
		t.Fatal("findRecordAction(publish) returned nil")
	}
	u := &checkUser{ID: 1}
	ok, err := cr.canRunRecordAction(context.Background(), u, pub, &checkProduct{Name: "Cake"})
	if err != nil || !ok {
		t.Fatalf("canRun(Cake) = %v, %v; want true, nil", ok, err)
	}
	ok, err = cr.canRunRecordAction(context.Background(), u, pub, &checkProduct{Name: "Hidden"})
	if err != nil || ok {
		t.Fatalf("canRun(Hidden) = %v, %v; want false, nil", ok, err)
	}
	actCtx := ActionContext[checkUser]{Context: context.Background(), User: u, Locale: Vi, Timezone: time.UTC}
	out, err := cr.runRecordAction(actCtx, pub, &checkProduct{Name: "Cake"}, nil)
	if err != nil || out.Title != "Đã đăng Cake" {
		t.Fatalf("runRecordAction(publish) = %+v, %v", out, err)
	}

	arc := cr.findRecordAction("archive")
	if arc == nil || arc.newInput == nil {
		t.Fatal("findRecordAction(archive) missing or has nil newInput")
	}
	fields, found := cr.findActionFields("archive")
	if !found || len(fields) != 3 || fields[2].relation == nil {
		t.Fatalf("findActionFields(archive) = %d fields (found=%v)", len(fields), found)
	}
	inPtr := arc.newInput().(*actionCancelInput)
	inPtr.Reason = "Hết hàng theo mùa"
	inPtr.Restock = true
	arcOut, err := cr.runRecordAction(actCtx, arc, &checkProduct{Name: "Cake"}, inPtr)
	if err != nil || arcOut.Status != schema.NotificationWarning || arcOut.Body != "Hết hàng theo mùa" || arcOut.Redirect != "products" {
		t.Fatalf("runRecordAction(archive) = %+v, %v", arcOut, err)
	}

	bulk := cr.findBulkAction("mark-visible")
	if bulk == nil {
		t.Fatal("findBulkAction(mark-visible) returned nil")
	}
	bulkOut, err := cr.runBulkAction(actCtx, bulk, []*checkProduct{{Name: "Cake"}}, nil)
	if err != nil || bulkOut.Body != "Cake" {
		t.Fatalf("runBulkAction = %+v, %v", bulkOut, err)
	}

	hdr := cr.findListHeaderAction("recalculate-stock")
	if hdr == nil {
		t.Fatal("findListHeaderAction(recalculate-stock) returned nil")
	}
	hOK, err := cr.canRunHeaderAction(context.Background(), u, hdr)
	if err != nil || !hOK {
		t.Fatalf("canRunHeaderAction = %v, %v", hOK, err)
	}
	hOut, err := cr.runHeaderAction(actCtx, hdr, nil)
	if err != nil || hOut.Title != "Đã đồng bộ tồn kho" {
		t.Fatalf("runHeaderAction = %+v, %v", hOut, err)
	}
}

func TestCustomActionPanelCheckRejections(t *testing.T) {
	noopRecord := func(ActionContext[checkUser], *checkProduct) (ActionOutcome, error) { return ActionSuccess("ok"), nil }
	noopBulk := func(ActionContext[checkUser], []*checkProduct) (ActionOutcome, error) {
		return ActionSuccess("ok"), nil
	}
	noopHeader := func(ActionContext[checkUser]) (ActionOutcome, error) { return ActionSuccess("ok"), nil }

	withTable := func(fn func(t *Table)) *Panel[checkUser] {
		return panel().Resource(categories()).Resource(products(func(p *checkProduct) *Table {
			tbl := NewTable().Column(col(&p.Name))
			fn(tbl)
			return tbl
		}))
	}

	cases := map[string]struct {
		panel *Panel[checkUser]
		want  string
	}{
		"missing row CanRun": {
			withTable(func(t *Table) { t.Action(NewAction[checkProduct, checkUser]("publish", "Đăng").Handle(noopRecord)) }),
			"missing CanRun(..)",
		},
		"missing header CanRun": {
			withTable(func(t *Table) { t.HeaderAction(NewHeaderAction[checkUser]("sync", "Đồng bộ").Handle(noopHeader)) }),
			"missing CanRun(..)",
		},
		"missing bulk CanRun": {
			withTable(func(t *Table) {
				t.BulkAction(NewBulkAction[checkProduct, checkUser]("bulk-sync", "Đồng bộ").Handle(noopBulk))
			}),
			"missing CanRun(..)",
		},
		"missing Handle": {
			withTable(func(t *Table) {
				t.Action(NewAction[checkProduct, checkUser]("publish", "Đăng").CanRun(allowRecord[checkProduct]))
			}),
			"missing Handle(..)",
		},
		"reserved bulk_delete": {
			withTable(func(t *Table) {
				t.BulkAction(NewBulkAction[checkProduct, checkUser]("bulk_delete", "Xoá").CanRun(allowRecord[checkProduct]).Handle(noopBulk))
			}),
			"reserved action name",
		},
		"reserved edit": {
			withTable(func(t *Table) {
				t.Action(NewAction[checkProduct, checkUser]("edit", "Sửa").CanRun(allowRecord[checkProduct]).Handle(noopRecord))
			}),
			"reserved action name",
		},
		"bad slug": {
			withTable(func(t *Table) {
				t.Action(NewAction[checkProduct, checkUser]("Bad_Slug", "Lỗi").CanRun(allowRecord[checkProduct]).Handle(noopRecord))
			}),
			"must use lowercase",
		},
		"duplicate row": {
			withTable(func(t *Table) { t.Action(validRowAction()).Action(validRowAction()) }),
			"two row actions use the name `publish`",
		},
		"cross slot collision": {
			withTable(func(t *Table) {
				t.Action(validRowAction()).BulkAction(
					NewBulkAction[checkProduct, checkUser]("publish", "Đăng").CanRun(allowRecord[checkProduct]).Handle(noopBulk),
				)
			}),
			"collides",
		},
		"min_reason out of range": {
			withTable(func(t *Table) {
				t.Action(NewAction[checkProduct, checkUser]("cancel", "Huỷ").ConfirmReason("Huỷ?", "", 0).CanRun(allowRecord[checkProduct]).Handle(noopRecord))
			}),
			"min_reason(0)",
		},
		"wrong model type": {
			withTable(func(t *Table) {
				t.Action(NewAction[checkCategory, checkUser]("publish", "Đăng").CanRun(allowRecord[checkCategory]).Handle(
					func(ActionContext[checkUser], *checkCategory) (ActionOutcome, error) { return ActionSuccess("ok"), nil },
				))
			}),
			"does not match resource model",
		},
		"wrong user type": {
			withTable(func(t *Table) {
				t.Action(NewAction[checkProduct, otherActionUser]("publish", "Đăng").CanRun(
					func(*checkProduct) auth.Ability[otherActionUser] { return allowOther },
				).Handle(
					func(ActionContext[otherActionUser], *checkProduct) (ActionOutcome, error) {
						return ActionSuccess("ok"), nil
					},
				))
			}),
			"does not match resource user",
		},
		"relation without resource": {
			panel().Resource(products(func(p *checkProduct) *Table {
				return NewTable().Column(col(&p.Name)).Action(
					NewAction[checkProduct, checkUser]("assign", "Gán").
						Field(NewInputSelect("category_id", "Danh mục").Relationship(func(c *checkCategory) *string { return &c.Name })).
						CanRun(allowRecord[checkProduct]).
						Handle(noopRecord),
				)
			})),
			"no resource for `tinoleaf.checkCategory`",
		},
		"duplicate dialog field": {
			withTable(func(t *Table) {
				t.Action(NewAction[checkProduct, checkUser]("cancel", "Huỷ").
					Field(NewInputText("reason", "Lý do 1")).
					Field(NewInputText("reason", "Lý do 2")).
					CanRun(allowRecord[checkProduct]).
					Handle(noopRecord))
			}),
			"duplicate dialog field `reason`",
		},
	}

	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := tc.panel.check()
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("got %v, want error containing %q", err, tc.want)
			}
		})
	}
}
