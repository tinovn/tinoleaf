package resources

import (
	"context"
	"time"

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

type orderStatusOption struct {
	value models.OrderStatus
	label string
	color schema.Color
}

// docs:start order-badge

var orderStatuses = []orderStatusOption{
	{value: models.OrderStatusNew, label: "Chờ xử lý", color: schema.ColorWarning},
	{value: models.OrderStatusShip, label: "Đang giao", color: schema.ColorInfo},
	{value: models.OrderStatusPaid, label: "Đã thanh toán", color: schema.ColorSuccess},
	{value: models.OrderStatusCancel, label: "Đã huỷ", color: schema.ColorNeutral},
	{value: models.OrderStatusRefund, label: "Hoàn tiền", color: schema.ColorDanger},
}

// StatusBadge builds the colored order status badge column shared with dashboard widgets.
func StatusBadge(o *models.Order) tinoleaf.Column {
	col := tinoleaf.NewBadgeColumn(&o.Status).Label("Trạng thái")
	for _, s := range orderStatuses {
		col.Option(string(s.value), s.label, s.color)
	}
	return col
}

// docs:end

func orderStatusEntry(o *models.Order) tinoleaf.Entry {
	entry := tinoleaf.NewBadgeEntry(&o.Status).Label("Trạng thái")
	for _, s := range orderStatuses {
		entry.Option(string(s.value), s.label, s.color)
	}
	return entry
}

func orderQuery(context.Context, *models.User) *model.Builder[models.Order] {
	return model.Query[models.Order]()
}

// Orders is the admin resource for shop orders.
func Orders() *tinoleaf.Resource[models.Order, models.User] {
	return &tinoleaf.Resource[models.Order, models.User]{
		Slug:        "orders",
		Icon:        schema.IconClipboard,
		Label:       "đơn hàng",
		PluralLabel: "Đơn hàng",
		Table: func(o *models.Order) *tinoleaf.Table {
			statusFilter := tinoleaf.NewSelectFilter(&o.Status).Label("Trạng thái")
			for _, s := range orderStatuses {
				statusFilter.Option(string(s.value), s.label)
			}
			return tinoleaf.NewTable().
				Column(
					tinoleaf.NewTextColumn(&o.Code).
						Label("Đơn").
						Mono().
						Searchable().
						Sortable(),
				).
				Column(
					tinoleaf.NewTextColumn(&o.CustomerID).
						Label("Khách").
						Relationship(func(c *models.Customer) *string { return &c.Name }),
				).
				Column(
					tinoleaf.NewNumberColumn(&o.ItemsCount).
						Label("Số món").
						Suffix("món").
						HideBelow(schema.BreakpointMd),
				).
				Column(tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng").Sortable()).
				Column(StatusBadge(o)).
				Column(tinoleaf.NewDateColumn(&o.PlacedAt).Label("Lúc đặt").Sortable()).
				Filter(statusFilter.Chips()).
				DefaultSort(&o.PlacedAt, tinoleaf.Desc).
				ViewAction().
				EditAction().
				DeleteAction().
				BulkDeleteAction()
		},
		Form: func(o *models.Order) *tinoleaf.Form {
			statusSelect := tinoleaf.NewSelect(&o.Status).Label("Trạng thái")
			for _, s := range orderStatuses {
				statusSelect.Option(string(s.value), s.label)
			}
			return tinoleaf.NewForm().
				Section(
					tinoleaf.NewSection("Đơn hàng").
						Field(tinoleaf.NewTextInput(&o.Code).Label("Mã đơn").Mono().Required()).
						Field(
							tinoleaf.NewSelect(&o.CustomerID).
								Label("Khách").
								Relationship(func(c *models.Customer) *string { return &c.Name }).
								Searchable().
								Hint("Để trống nếu là khách vãng lai."),
						).
						Field(statusSelect.Required()).
						Field(tinoleaf.NewDateTimePicker(&o.PlacedAt).Label("Đặt lúc").Required()),
				).
				Section(
					tinoleaf.NewSection("Tiền").
						Aside().
						Field(tinoleaf.NewNumberInput(&o.ItemsCount).Label("Số món").Min(1).Required()).
						Field(tinoleaf.NewMoneyInput(&o.Total).Label("Tổng").Required()),
				)
		},
		// docs:start order-infolist
		Infolist: func(o *models.Order) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().
				Columns(2).
				Section(
					tinoleaf.NewInfolistSection("Thông tin đơn hàng").
						Columns(2).
						Entry(tinoleaf.NewTextEntry(&o.Code).Label("Mã đơn").Mono().Copyable()).
						Entry(
							tinoleaf.NewTextEntry(&o.CustomerID).
								Label("Khách hàng").
								Relationship(func(c *models.Customer) *string { return &c.Name }).
								Placeholder("Khách vãng lai"),
						).
						Entry(orderStatusEntry(o)).
						Entry(tinoleaf.NewDateEntry(&o.PlacedAt).Label("Đặt lúc")),
				).
				Section(
					tinoleaf.NewInfolistSection("Giá trị đơn").
						Aside().
						Entry(tinoleaf.NewNumberEntry(&o.ItemsCount).Label("Số món").Suffix("món")).
						Entry(tinoleaf.NewMoneyEntry(&o.Total).Label("Tổng cộng")),
				)
		},
		// docs:end
		Query:      orderQuery,
		CanViewAny: policies.OrderViewAny,
		CanView:    policies.OrderView,
		CanCreate:  policies.OrderCreate,
		CanUpdate:  policies.OrderUpdate,
		CanDelete:  policies.OrderDelete,
		Create: tinoleaf.CreateWith(func(ctx context.Context, _ *models.User, in OrderCreateInput) (*models.Order, error) {
			o := models.Order{
				Code:       in.Code,
				CustomerID: in.CustomerID,
				ItemsCount: in.ItemsCount,
				Total:      in.Total,
				Status:     in.Status,
				PlacedAt:   in.PlacedAt,
			}
			return &o, model.Create(ctx, &o)
		}),
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *models.User, o *models.Order, in OrderUpdateInput) error {
			// Only the fields the request sent: a column it left out keeps what is in the database now.
			return model.Update(ctx, o, db.Values{
				"code":        in.Code,
				"customer_id": in.CustomerID,
				"items_count": in.ItemsCount,
				"total":       in.Total,
				"status":      in.Status,
				"placed_at":   in.PlacedAt,
			})
		}),
		// docs:start order-navigation-badge
		NavigationBadge: func(ctx context.Context, user *models.User) (int64, error) {
			waiting, err := orderQuery(ctx, user).WhereEq("status", models.OrderStatusNew).Count(ctx)
			return int64(waiting), err
		},
		// docs:end
	}
}

// OrderCreateInput holds the fields accepted when creating an order.
type OrderCreateInput struct {
	Code       string             `json:"code"`
	CustomerID *int64             `json:"customer_id"`
	ItemsCount int32              `json:"items_count"`
	Total      int64              `json:"total"`
	Status     models.OrderStatus `json:"status"`
	PlacedAt   time.Time          `json:"placed_at"`
}

// Rules validates fields for creating an order.
func (f *OrderCreateInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Code, rule.Required, rule.Max(255), model.Unique[models.Order]()),
		rule.Field(&f.CustomerID, model.Exists[models.Customer]()),
		rule.Field(&f.ItemsCount, rule.Required, rule.Min(1)),
		rule.Field(&f.Total, rule.Required, rule.Min(0)),
		rule.Field(&f.Status, rule.Required, rule.In(
			models.OrderStatusNew,
			models.OrderStatusShip,
			models.OrderStatusPaid,
			models.OrderStatusCancel,
			models.OrderStatusRefund,
		)),
		rule.Field(&f.PlacedAt, rule.Required),
	)
}

// OrderUpdateInput holds the fields accepted when partially updating an order.
type OrderUpdateInput struct {
	Code       validation.Sometimes[string]             `json:"code"`
	CustomerID validation.Sometimes[*int64]             `json:"customer_id"`
	ItemsCount validation.Sometimes[int32]              `json:"items_count"`
	Total      validation.Sometimes[int64]              `json:"total"`
	Status     validation.Sometimes[models.OrderStatus] `json:"status"`
	PlacedAt   validation.Sometimes[time.Time]          `json:"placed_at"`
}

// Rules validates fields for updating an order, ignoring the edited record's own code.
func (f *OrderUpdateInput) Rules(r *web.Request) (validation.Rules, error) {
	return validation.For(f,
		rule.Field(&f.Code, rule.Required, rule.Max(255), model.Unique[models.Order]().Ignore(routeKey(r))),
		rule.Field(&f.CustomerID, model.Exists[models.Customer]()),
		rule.Field(&f.ItemsCount, rule.Required, rule.Min(1)),
		rule.Field(&f.Total, rule.Required, rule.Min(0)),
		rule.Field(&f.Status, rule.Required, rule.In(
			models.OrderStatusNew,
			models.OrderStatusShip,
			models.OrderStatusPaid,
			models.OrderStatusCancel,
			models.OrderStatusRefund,
		)),
		rule.Field(&f.PlacedAt, rule.Required),
	), nil
}
