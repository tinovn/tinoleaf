package resources

import (
	"context"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/policies"
)

type customerTierOption struct {
	value string
	label string
	color schema.Color
}

var customerTiers = []customerTierOption{
	{value: "vip", label: "Thân thiết", color: schema.ColorSuccess},
	{value: "new", label: "Mới", color: schema.ColorInfo},
	{value: "regular", label: "Thường", color: schema.ColorNeutral},
}

func upgradeVipAction() *tinoleaf.Action[models.Customer, models.User] {
	return tinoleaf.NewAction[models.Customer, models.User]("upgrade-vip", "Nâng hạng Thân thiết").
		Icon(schema.IconCrown).
		Color(schema.ColorSuccess).
		Confirm("Nâng hạng khách hàng?", "Khách sẽ chuyển sang hạng Thân thiết.").
		CanRun(func(c *models.Customer) auth.Ability[models.User] {
			return func(ctx context.Context, u *models.User) error {
				if err := policies.CustomerUpdate(c)(ctx, u); err != nil {
					return err
				}
				return auth.Allow(c.Tier != "vip")
			}
		}).
		Handle(func(ctx tinoleaf.ActionContext[models.User], c *models.Customer) (tinoleaf.ActionOutcome, error) {
			if err := model.Update(ctx, c, db.Values{"tier": "vip"}); err != nil {
				return tinoleaf.ActionOutcome{}, err
			}
			return tinoleaf.ActionSuccess("Đã nâng hạng Thân thiết."), nil
		})
}

// Customers is the admin resource for shop customers.
func Customers() *tinoleaf.Resource[models.Customer, models.User] {
	return &tinoleaf.Resource[models.Customer, models.User]{
		Slug:        "customers",
		Icon:        schema.IconUsers,
		Label:       "khách hàng",
		PluralLabel: "Khách hàng",
		// docs:start customer-table
		Table: func(c *models.Customer) *tinoleaf.Table {
			tierCol := tinoleaf.NewBadgeColumn(&c.Tier).Label("Hạng")
			tierFilter := tinoleaf.NewSelectFilter(&c.Tier).Label("Hạng")
			for _, t := range customerTiers {
				tierCol.Option(t.value, t.label, t.color)
				tierFilter.Option(t.value, t.label)
			}
			return tinoleaf.NewTable().
				Column(
					tinoleaf.NewTextColumn(&c.Name).
						Label("Khách").
						Description(&c.Email).
						Searchable().
						Sortable(),
				).
				Column(
					tinoleaf.NewTextColumn(&c.Phone).
						Label("Điện thoại").
						Mono().
						MaskVNPhone(),
				).
				Column(
					tinoleaf.NewTextColumn(&c.IDCard).
						Label("Số căn cước").
						Mono().
						MaskVNID(),
				).
				Column(tierCol).
				Filter(tierFilter.Chips()).
				DefaultSort(&c.Name, tinoleaf.Asc).
				QuickView().
				ViewAction().
				EditAction().
				DeleteAction().
				BulkDeleteAction().
				ExportCSV(
					tinoleaf.NewCSVExport[models.User]().
						Filename("khach-hang.csv").
						CanExport(policies.CustomerViewAny).
						CanExportUnmasked(policies.CustomerViewAny),
				)
		},
		// docs:end
		Form: func(c *models.Customer) *tinoleaf.Form {
			tierRadio := tinoleaf.NewRadio(&c.Tier).
				Label("Hạng khách hàng").
				OptionWithDescription("regular", "Thường", "Tích điểm cơ bản 1%").
				OptionWithDescription("vip", "Thân thiết", "Ưu đãi sinh nhật và miễn phí giao gần").
				OptionWithDescription("new", "Mới", "Khách vừa đăng ký trong 30 ngày").
				Cards().
				Required()
			return tinoleaf.NewForm().
				Field(tinoleaf.NewTextInput(&c.Name).Label("Tên").Required()).
				Field(tinoleaf.NewTextInput(&c.Email).Label("Email").Email().Required()).
				Field(tinoleaf.NewTextInput(&c.Phone).Label("Điện thoại").VNPhone()).
				Field(tinoleaf.NewTextInput(&c.TaxCode).Label("Mã số thuế").Mono().VNTaxCode()).
				Field(tinoleaf.NewTextInput(&c.IDCard).Label("Số căn cước").Mono().VNIDCard()).
				Field(tierRadio)
		},
		Infolist: func(c *models.Customer) *tinoleaf.Infolist {
			tierEntry := tinoleaf.NewBadgeEntry(&c.Tier).Label("Hạng")
			for _, t := range customerTiers {
				tierEntry.Option(t.value, t.label, t.color)
			}
			return tinoleaf.NewInfolist().
				Columns(2).
				Section(
					tinoleaf.NewInfolistSection("Hồ sơ khách hàng").
						Columns(2).
						Entry(tinoleaf.NewTextEntry(&c.Name).Label("Tên")).
						Entry(tinoleaf.NewTextEntry(&c.Email).Label("Email").Copyable()).
						Entry(tinoleaf.NewTextEntry(&c.Phone).Label("Điện thoại").Mono().Placeholder("Chưa có")).
						Entry(tinoleaf.NewTextEntry(&c.TaxCode).Label("Mã số thuế").Mono().Placeholder("Chưa có")).
						Entry(tierEntry),
				).
				Section(
					tinoleaf.NewInfolistSection("Thời gian").
						Aside().
						Entry(tinoleaf.NewDateEntry(&c.CreatedAt).Label("Ngày tạo")),
				)
		},
		GlobalSearchColumns:  func(c *models.Customer) []any { return []any{&c.Name, &c.Email} },
		GlobalSearchSubtitle: func(c *models.Customer) string { return c.Email },
		// The customer's orders below the customer view page; an order created there belongs to the customer.
		// docs:start customer-orders-view-only
		Relations: []tinoleaf.RelationOf[models.Customer, models.User]{
			tinoleaf.NewHasMany[models.Customer, models.Order, models.User]("orders", Orders(), func(o *models.Order) any { return &o.CustomerID }).
				Title("Đơn hàng của khách").
				HiddenOnEdit().
				AllowOnView().
				Form(customerOrderForm),
		},
		// docs:end
		Query: func(context.Context, *models.User) *model.Builder[models.Customer] {
			return model.Query[models.Customer]()
		},
		CanViewAny: policies.CustomerViewAny,
		CanView:    policies.CustomerView,
		CanCreate:  policies.CustomerCreate,
		CanUpdate:  policies.CustomerUpdate,
		CanDelete:  policies.CustomerDelete,
		HeaderActions: []tinoleaf.RecordAction[models.Customer, models.User]{
			upgradeVipAction(),
		},
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *models.User, in CustomerCreateInput) (*models.Customer, error) {
			c := models.Customer{
				Name:    in.Name,
				Email:   in.Email,
				Phone:   in.Phone,
				TaxCode: in.TaxCode,
				IDCard:  in.IDCard,
				Tier:    in.Tier,
			}
			return &c, model.Create(ctx, &c)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *models.User, c *models.Customer, in CustomerUpdateInput) error {
			// Only the fields the request sent: a column it left out keeps what is in the database now.
			return model.Update(ctx, c, db.Values{
				"name":     in.Name,
				"email":    in.Email,
				"phone":    in.Phone,
				"tax_code": in.TaxCode,
				"id_card":  in.IDCard,
				"tier":     in.Tier,
			})
		}),
	}
}

// CustomerCreateInput holds the fields accepted when creating a customer.
type CustomerCreateInput struct {
	Name    string  `json:"name"`
	Email   string  `json:"email"`
	Phone   *string `json:"phone"`
	TaxCode *string `json:"tax_code"`
	IDCard  *string `json:"id_card"`
	Tier    string  `json:"tier"`
}

// Rules validates fields for creating a customer.
func (f *CustomerCreateInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Name, rule.Required, rule.Max(255)),
		rule.Field(&f.Email, rule.Required, rule.Max(255), rule.Email, model.Unique[models.Customer]()),
		rule.Field(&f.Phone, rule.Max(255)),
		rule.Field(&f.TaxCode, rule.Max(255)),
		rule.Field(&f.IDCard, rule.Max(255)),
		rule.Field(&f.Tier, rule.Required, rule.In("vip", "new", "regular")),
	)
}

// CustomerUpdateInput holds the fields accepted when partially updating a customer.
type CustomerUpdateInput struct {
	Name    validation.Sometimes[string]  `json:"name"`
	Email   validation.Sometimes[string]  `json:"email"`
	Phone   validation.Sometimes[*string] `json:"phone"`
	TaxCode validation.Sometimes[*string] `json:"tax_code"`
	IDCard  validation.Sometimes[*string] `json:"id_card"`
	Tier    validation.Sometimes[string]  `json:"tier"`
}

// Rules validates fields for updating a customer, ignoring the edited record's own email.
func (f *CustomerUpdateInput) Rules(r *web.Request) (validation.Rules, error) {
	return validation.For(f,
		rule.Field(&f.Name, rule.Required, rule.Max(255)),
		rule.Field(&f.Email, rule.Required, rule.Max(255), rule.Email, model.Unique[models.Customer]().Ignore(routeKey(r))),
		rule.Field(&f.Phone, rule.Max(255)),
		rule.Field(&f.TaxCode, rule.Max(255)),
		rule.Field(&f.IDCard, rule.Max(255)),
		rule.Field(&f.Tier, rule.Required, rule.In("vip", "new", "regular")),
	), nil
}
