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

type checkGlobalSearchAccount struct {
	ID              int64      `json:"id"`
	Name            string     `json:"name"`
	Email           string     `json:"email"`
	Phone           *string    `json:"phone"`
	Price           int64      `json:"price"`
	Password        string     `json:"password"`
	RememberToken   string     `json:"remember_token"`
	TwoFactorSecret string     `json:"two_factor_secret"`
	RecoveryCodes   string     `json:"recovery_codes"`
	APIToken        string     `json:"api_token"`
	CCCD            string     `json:"cccd"`
	DeletedAt       *time.Time `json:"deleted_at"`
}

func globalSearchTestResource(
	cols func(p *checkGlobalSearchAccount) []any,
	subtitle func(record *checkGlobalSearchAccount) string,
) *Resource[checkGlobalSearchAccount, checkUser] {
	return &Resource[checkGlobalSearchAccount, checkUser]{
		Slug:        "accounts",
		Icon:        schema.IconUsers,
		Label:       "tài khoản",
		PluralLabel: "Tài khoản",
		Table: func(p *checkGlobalSearchAccount) *Table {
			return NewTable().Column(NewTextColumn(&p.Name).Label("Tên"))
		},
		Form: func(p *checkGlobalSearchAccount) *Form {
			return NewForm().Field(NewTextInput(&p.Name).Required())
		},
		GlobalSearchColumns:  cols,
		GlobalSearchSubtitle: subtitle,
		Query: func(context.Context, *checkUser) *model.Builder[checkGlobalSearchAccount] {
			return model.Query[checkGlobalSearchAccount]()
		},
		CanViewAny: allow,
		CanView:    allowRecord[checkGlobalSearchAccount],
		CanCreate:  allow,
		CanUpdate:  allowRecord[checkGlobalSearchAccount],
		CanDelete:  allowRecord[checkGlobalSearchAccount],
	}
}

func TestGlobalSearchDefaultsAreNilAndEmpty(t *testing.T) {
	r := globalSearchTestResource(nil, nil)
	if r.GlobalSearchColumns != nil || r.GlobalSearchSubtitle != nil {
		t.Fatalf("expected GlobalSearchColumns and GlobalSearchSubtitle to default to nil")
	}
	p := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(r)
	if p.globalSearchPlaceholderText() != "" {
		t.Fatalf("default placeholder = %q, want empty", p.globalSearchPlaceholderText())
	}
	rts, err := p.check()
	if err != nil {
		t.Fatalf("panel.check() error = %v", err)
	}
	if cols := rts[0].meta().globalSearchColumnNames(); len(cols) != 0 {
		t.Fatalf("globalSearchColumnNames = %v, want empty", cols)
	}
}

func TestGlobalSearchResolvesStringColumnsSubtitleAndPlaceholder(t *testing.T) {
	r := globalSearchTestResource(
		func(p *checkGlobalSearchAccount) []any {
			return []any{&p.Name, &p.Email, &p.Phone}
		},
		func(a *checkGlobalSearchAccount) string {
			return a.Email
		},
	)
	p := NewPanel[checkUser]("admin").
		Path("/admin").
		Access(allow).
		GlobalSearchPlaceholder("Tìm đơn hàng, sản phẩm, khách hàng…").
		Resource(r)

	if got := p.globalSearchPlaceholderText(); got != "Tìm đơn hàng, sản phẩm, khách hàng…" {
		t.Fatalf("globalSearchPlaceholderText = %q", got)
	}
	rts, err := p.check()
	if err != nil {
		t.Fatalf("panel.check() error = %v", err)
	}
	gotCols := rts[0].meta().globalSearchColumnNames()
	wantCols := []string{"name", "email", "phone"}
	if !slices.Equal(gotCols, wantCols) {
		t.Fatalf("globalSearchColumnNames = %v, want %v", gotCols, wantCols)
	}
	sample := &checkGlobalSearchAccount{Name: "Lan Nguyễn", Email: "lan@example.vn"}
	if got := r.GlobalSearchSubtitle(sample); got != "lan@example.vn" {
		t.Fatalf("GlobalSearchSubtitle = %q, want lan@example.vn", got)
	}
}

func TestPanelCheckRejectsEmptyGlobalSearchPlaceholder(t *testing.T) {
	r := globalSearchTestResource(nil, nil)
	_, err := NewPanel[checkUser]("admin").
		Path("/admin").
		Access(allow).
		GlobalSearchPlaceholder("   ").
		Resource(r).
		check()
	if err == nil || !strings.Contains(err.Error(), "GlobalSearchPlaceholder") {
		t.Fatalf("err = %v, want GlobalSearchPlaceholder error", err)
	}
}

func TestPanelCheckRejectsInvalidGlobalSearchColumns(t *testing.T) {
	var outside string
	cases := []struct {
		name string
		cols func(p *checkGlobalSearchAccount) []any
		want string
	}{
		{
			name: "nil entry",
			cols: func(p *checkGlobalSearchAccount) []any { return []any{&p.Name, nil} },
			want: "nil pointer",
		},
		{
			name: "non-pointer entry",
			cols: func(p *checkGlobalSearchAccount) []any { return []any{p.Name} },
			want: "expected a pointer",
		},
		{
			name: "pointer outside prototype",
			cols: func(*checkGlobalSearchAccount) []any { return []any{&outside} },
			want: "not a column field",
		},
		{
			name: "integer column",
			cols: func(p *checkGlobalSearchAccount) []any { return []any{&p.Price} },
			want: "must be a string column",
		},
		{
			name: "timestamp column",
			cols: func(p *checkGlobalSearchAccount) []any { return []any{&p.DeletedAt} },
			want: "must be a string column",
		},
		{
			name: "duplicate column",
			cols: func(p *checkGlobalSearchAccount) []any { return []any{&p.Email, &p.Email} },
			want: "duplicate column `email`",
		},
		{
			name: "password",
			cols: func(p *checkGlobalSearchAccount) []any { return []any{&p.Password} },
			want: "sensitive column `password`",
		},
		{
			name: "remember_token",
			cols: func(p *checkGlobalSearchAccount) []any { return []any{&p.RememberToken} },
			want: "sensitive column `remember_token`",
		},
		{
			name: "two_factor_secret",
			cols: func(p *checkGlobalSearchAccount) []any { return []any{&p.TwoFactorSecret} },
			want: "sensitive column `two_factor_secret`",
		},
		{
			name: "recovery_codes",
			cols: func(p *checkGlobalSearchAccount) []any { return []any{&p.RecoveryCodes} },
			want: "sensitive column `recovery_codes`",
		},
		{
			name: "api_token",
			cols: func(p *checkGlobalSearchAccount) []any { return []any{&p.APIToken} },
			want: "sensitive column `api_token`",
		},
		{
			name: "cccd",
			cols: func(p *checkGlobalSearchAccount) []any { return []any{&p.CCCD} },
			want: "sensitive column `cccd`",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := globalSearchTestResource(tc.cols, nil)
			_, err := NewPanel[checkUser]("admin").Path("/admin").Access(allow).Resource(r).check()
			if err == nil {
				t.Fatalf("expected error for %s", tc.name)
			}
			msg := err.Error()
			if !strings.Contains(msg, tc.want) {
				t.Fatalf("error %q does not contain %q", msg, tc.want)
			}
		})
	}

	if err := checkGlobalSearchColumns("orders", []string{"orders.code"}); err == nil || !strings.Contains(err.Error(), "plain identifier") {
		t.Fatalf("err = %v, want plain identifier error", err)
	}
}
