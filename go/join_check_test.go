package tinoleaf

import (
	"context"
	"strings"
	"testing"

	"go.laravel.com/model"
)

type checkCombo struct {
	ID   int64
	Name string
	Tags []checkCategory `model:"belongs_to_many"`
}

type checkRegroup struct {
	TagIDs []string `json:"tag_ids"`
}

func combos(table func(c *checkCombo) *Table, field func() *MultiSelect) *Resource[checkCombo, checkUser] {
	return &Resource[checkCombo, checkUser]{
		Slug:  "combos",
		Query: func(context.Context, *checkUser) *model.Builder[checkCombo] { return model.Query[checkCombo]() },
		Table: table,
		Form: func(c *checkCombo) *Form {
			return NewForm().Field(NewTextInput(&c.Name)).Field(field())
		},
		CanViewAny: allow, CanCreate: allow,
		CanView: allowRecord[checkCombo], CanUpdate: allowRecord[checkCombo], CanDelete: allowRecord[checkCombo],
	}
}

func TestAJoinTableFieldBootsInAFormButNotInADialog(t *testing.T) {
	tags := func() *MultiSelect {
		return NewMultiSelectRelation("tag_ids", "tags", func(c *checkCategory) *string { return &c.Name })
	}
	plain := func(c *checkCombo) *Table { return NewTable().Column(col(&c.Name)) }
	if _, err := panel().Resource(categories()).Resource(combos(plain, tags)).check(); err != nil {
		t.Fatalf("a join table field in a form: %v", err)
	}

	cases := map[string]struct {
		resource *Resource[checkCombo, checkUser]
		want     string
	}{
		"other title model": {combos(plain, func() *MultiSelect {
			return NewMultiSelectRelation("tag_ids", "tags", func(p *checkProduct) *string { return &p.Name })
		}), "holds tinoleaf.checkCategory, not the model of its title"},
		"in a dialog": {combos(func(c *checkCombo) *Table {
			return plain(c).Action(NewActionWithInput[checkRegroup, checkCombo, checkUser]("regroup", "Đổi nhãn").
				Field(tags()).
				CanRun(allowRecord[checkCombo]).
				Handle(func(ActionContext[checkUser], *checkCombo, checkRegroup) (ActionOutcome, error) {
					return ActionSuccess("ok"), nil
				}))
		}, tags), "dialog field `tag_ids` uses NewMultiSelectRelation"},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := panel().Resource(categories()).Resource(products(plainTable)).Resource(c.resource).check()
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Fatalf("got %v, want an error containing %q", err, c.want)
			}
		})
	}
}
