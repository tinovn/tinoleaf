package resources

import (
	"context"
	"fmt"
	"log/slog"
	"strings"
	"time"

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
	"github.com/tinovn/tinoleaf/go/examples/shop/services"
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
func StatusBadge(o *models.Order) *tinoleaf.BadgeColumn {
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

// docs:start order-custom-actions

// CancelOrderInput holds the dialog form values for cancelling an order.
type CancelOrderInput struct {
	Reason  string `json:"reason"`
	Restock bool   `json:"restock"`
}

// Rules validates the cancel-order dialog input.
func (f *CancelOrderInput) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Reason, rule.Required, rule.Min(10), rule.Max(500)),
	)
}

func orderViewHref(ctx context.Context, id int64) string {
	return fmt.Sprintf("%s/orders/%d", services.AdminPathOf(ctx), id)
}

// notifyAdmins sends a panel notification to every admin user, logging failures without failing the action.
func notifyAdmins(ctx context.Context, notification *tinoleaf.PanelNotification) {
	admins, err := model.Query[models.User]().WhereEq("is_admin", true).Get(ctx)
	if err != nil {
		slog.WarnContext(ctx, "shop: không tải được danh sách quản trị viên để gửi thông báo", "error", err)
		return
	}
	for _, admin := range admins {
		if err := notification.Send(ctx, "admin", admin); err != nil {
			slog.WarnContext(ctx, "shop: không gửi được thông báo đơn hàng", "user_id", admin.ID, "error", err)
		}
	}
}

func confirmOrderAction() *tinoleaf.Action[models.Order, models.User] {
	return tinoleaf.NewAction[models.Order, models.User]("confirm-order", "Xác nhận & giao").
		Icon(schema.IconCheck).
		Color(schema.ColorSuccess).
		Confirm("Xác nhận đơn hàng?", "Đơn sẽ chuyển sang trạng thái Đang giao.").
		CanRun(func(o *models.Order) auth.Ability[models.User] {
			return func(ctx context.Context, u *models.User) error {
				if err := policies.OrderUpdate(o)(ctx, u); err != nil {
					return err
				}
				return auth.Allow(o.Status == models.OrderStatusNew)
			}
		}).
		Handle(func(ctx tinoleaf.ActionContext[models.User], o *models.Order) (tinoleaf.ActionOutcome, error) {
			if err := model.Update(ctx, o, db.Values{"status": models.OrderStatusShip}); err != nil {
				return tinoleaf.ActionOutcome{}, err
			}
			notifyAdmins(
				ctx,
				tinoleaf.NewPanelNotification(
					schema.NotificationSuccess,
					fmt.Sprintf("Đơn #%s đã chuyển sang Đang giao", o.Code),
				).Href(orderViewHref(ctx, o.ID)),
			)
			return tinoleaf.ActionSuccess(fmt.Sprintf("Đã xác nhận đơn #%s", o.Code)), nil
		})
}

func cancelOrderAction() *tinoleaf.InputAction[CancelOrderInput, models.Order, models.User] {
	return tinoleaf.NewActionWithInput[CancelOrderInput, models.Order, models.User]("cancel-order", "Huỷ đơn").
		Icon(schema.IconWarning).
		Color(schema.ColorDanger).
		Confirm("Huỷ đơn hàng", "Nhập lý do huỷ đơn tối thiểu 10 ký tự để lưu lịch sử xử lý.").
		ConfirmLabel("Huỷ đơn").
		Field(
			tinoleaf.NewInputTextarea("reason", "Lý do huỷ").
				Required().
				MaxLength(500).
				Rows(3),
		).
		Field(tinoleaf.NewInputToggle("restock", "Hoàn tồn kho").Default(true)).
		CanRun(func(o *models.Order) auth.Ability[models.User] {
			return func(ctx context.Context, u *models.User) error {
				if err := policies.OrderUpdate(o)(ctx, u); err != nil {
					return err
				}
				return auth.Allow(o.Status != models.OrderStatusCancel && o.Status != models.OrderStatusRefund)
			}
		}).
		Handle(func(ctx tinoleaf.ActionContext[models.User], o *models.Order, in CancelOrderInput) (tinoleaf.ActionOutcome, error) {
			if err := model.Update(ctx, o, db.Values{"status": models.OrderStatusCancel}); err != nil {
				return tinoleaf.ActionOutcome{}, err
			}
			notifyAdmins(
				ctx,
				tinoleaf.NewPanelNotification(
					schema.NotificationWarning,
					fmt.Sprintf("Đơn #%s đã huỷ", o.Code),
				).Body(strings.TrimSpace(in.Reason)).Href(orderViewHref(ctx, o.ID)),
			)
			outcome := tinoleaf.ActionWarning(fmt.Sprintf("Đã huỷ đơn #%s", o.Code))
			if in.Restock {
				outcome = outcome.WithBody("Đã ghi nhận hoàn tồn kho cho đơn hàng.")
			}
			return outcome, nil
		})
}

func markPaidAction() *tinoleaf.BulkAction[models.Order, models.User] {
	return tinoleaf.NewBulkAction[models.Order, models.User]("mark-paid", "Đánh dấu đã thanh toán").
		Icon(schema.IconCheck).
		Color(schema.ColorSuccess).
		Confirm("Đánh dấu đã thanh toán?", "Các đơn đang Chờ xử lý hoặc Đang giao sẽ chuyển sang Đã thanh toán.").
		CanRun(func(o *models.Order) auth.Ability[models.User] {
			return func(ctx context.Context, u *models.User) error {
				if err := policies.OrderUpdate(o)(ctx, u); err != nil {
					return err
				}
				return auth.Allow(o.Status == models.OrderStatusNew || o.Status == models.OrderStatusShip)
			}
		}).
		Handle(func(ctx tinoleaf.ActionContext[models.User], orders []*models.Order) (tinoleaf.ActionOutcome, error) {
			for _, o := range orders {
				if err := model.Update(ctx, o, db.Values{"status": models.OrderStatusPaid}); err != nil {
					return tinoleaf.ActionOutcome{}, err
				}
			}
			return tinoleaf.ActionSuccess(fmt.Sprintf("Đã đánh dấu %d đơn hàng đã thanh toán", len(orders))), nil
		})
}

// docs:end

// docs:start order-row-link-action

func viewCustomerAction() *tinoleaf.Action[models.Order, models.User] {
	return tinoleaf.NewAction[models.Order, models.User]("view-customer", "Xem khách hàng").
		Icon(schema.IconUser).
		NewTab().
		CanRun(func(*models.Order) auth.Ability[models.User] { return policies.CustomerViewAny }).
		URL(func(o *models.Order) string {
			if o.CustomerID == nil {
				return ""
			}
			return fmt.Sprintf("%s/customers/%d", services.AdminPathFromEnv(), *o.CustomerID)
		})
}

// docs:end

// Orders is the admin resource for shop orders.
// customerOrderForm is an order of one customer, edited under the customer page: the server sets the
// customer, so the form has no customer select.
func customerOrderForm(o *models.Order) *tinoleaf.Form {
	statusSelect := tinoleaf.NewSelect(&o.Status).Label("Trạng thái")
	for _, s := range orderStatuses {
		statusSelect.Option(string(s.value), s.label)
	}
	return tinoleaf.NewForm().
		Field(tinoleaf.NewTextInput(&o.Code).Label("Mã đơn").Mono().Required()).
		Field(statusSelect.Required()).
		Field(tinoleaf.NewDateTimePicker(&o.PlacedAt).Label("Đặt lúc").Required()).
		Field(tinoleaf.NewNumberInput(&o.ItemsCount).Label("Số món").Min(1).Required()).
		Field(tinoleaf.NewMoneyInput(&o.Total).Label("Tổng").Required())
}

func Orders() *tinoleaf.Resource[models.Order, models.User] {
	confirmOrder := confirmOrderAction()
	cancelOrder := cancelOrderAction()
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
			// docs:start order-table-customizable
			return tinoleaf.NewTable().
				Customizable().
				// docs:start order-shortcuts-tabs
				SavedViews().
				Tab(tinoleaf.NewAllTableTab[models.Order, models.User]("Tất cả").Badge()).
				Tab(
					tinoleaf.NewTableTab[models.Order, models.User]("pending", "Chờ xử lý").
						Query(func(q *model.Builder[models.Order], _ *models.User) *model.Builder[models.Order] {
							return q.Where("orders.status", "=", models.OrderStatusNew)
						}).
						Badge().
						BadgeColor(schema.ColorWarning),
				).
				Tab(
					tinoleaf.NewTableTab[models.Order, models.User]("shipping", "Đang giao").
						Query(func(q *model.Builder[models.Order], _ *models.User) *model.Builder[models.Order] {
							return q.Where("orders.status", "=", models.OrderStatusShip)
						}).
						Badge().
						BadgeColor(schema.ColorInfo),
				).
				Tab(
					tinoleaf.NewTableTab[models.Order, models.User]("cancelled", "Đã huỷ").
						Query(func(q *model.Builder[models.Order], _ *models.User) *model.Builder[models.Order] {
							return q.Where("orders.status", "=", models.OrderStatusCancel)
						}),
				).
				// docs:end
				// docs:start order-table-columns
				// docs:start order-code-link
				Column(
					tinoleaf.NewTextColumn(&o.Code).
						Label("Đơn").
						Mono().
						Searchable().
						Sortable().
						URL(func(o *models.Order) string {
							return fmt.Sprintf("%s/orders/%d", services.AdminPathFromEnv(), o.ID)
						}),
				).
				// docs:end
				Column(
					tinoleaf.BelongsTo(
						tinoleaf.NewTextColumn(&o.CustomerID).Label("Khách hàng"),
						func(c *models.Customer) *string { return &c.Name },
					).Sortable().Searchable(),
				).
				Column(
					tinoleaf.NewNumberColumn(&o.ItemsCount).
						Label("Số món").
						Suffix("món").
						HideBelow(schema.BreakpointMd),
				).
				// docs:start order-column-summaries
				Column(
					tinoleaf.NewMoneyColumn(&o.Total).
						Label("Tổng").
						Sortable().
						Editable().
						Sum().
						Avg(),
				).
				// docs:end
				Column(StatusBadge(o).Editable()).
				Column(tinoleaf.NewDateColumn(&o.PlacedAt).Label("Lúc đặt").Sortable()).
				Column(tinoleaf.NewTextColumn(&o.Note).Label("Ghi chú").Limit(40)).
				// docs:end
				DefaultHidden("note").
				// docs:end
				// docs:start order-advanced-filters
				Filter(statusFilter).
				Filter(tinoleaf.NewDateRangeFilter(&o.PlacedAt).Label("Ngày đặt").Presets()).
				AdvancedFilters().
				AdvancedFilterField(tinoleaf.NewTextFilterField(&o.Note).Label("Ghi chú")).
				// docs:end
				DefaultSort(&o.PlacedAt, tinoleaf.Desc).
				ViewAction().
				Action(confirmOrder).
				Action(cancelOrder).
				Action(viewCustomerAction()).
				EditAction().
				DeleteAction().
				BulkAction(markPaidAction()).
				BulkDeleteAction().
				ExportCSV(
					tinoleaf.NewCSVExport[models.User]().
						Filename("don-hang.csv").
						CanExport(policies.OrderViewAny),
				)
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
						Field(tinoleaf.NewDateTimePicker(&o.PlacedAt).Label("Đặt lúc").Lunar().Required()).
						Field(tinoleaf.NewTextarea(&o.Note).Label("Ghi chú").Rows(3)),
				).
				Section(
					tinoleaf.NewSection("Tiền").
						Aside().
						Field(tinoleaf.NewNumberInput(&o.ItemsCount).Label("Số món").Min(1).Required()).
						Field(
							tinoleaf.NewMoneyInput(&o.Total).
								Label("Tổng").
								InWords().
								Required().
								DisabledWhen(tinoleaf.WhenIn(&o.Status, "cancel", "refund")),
						),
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
						Entry(tinoleaf.NewDateEntry(&o.PlacedAt).Label("Đặt lúc").Lunar()).
						Entry(
							tinoleaf.NewTextEntry(&o.Note).
								Label("Ghi chú").
								Placeholder("Không có").
								ColumnSpanFull(),
						),
				).
				Section(
					tinoleaf.NewInfolistSection("Giá trị đơn").
						Aside().
						Entry(tinoleaf.NewNumberEntry(&o.ItemsCount).Label("Số món").Suffix("món")).
						Entry(tinoleaf.NewMoneyEntry(&o.Total).Label("Tổng cộng").InWords()),
				)
		},
		// docs:end
		GlobalSearchColumns: func(o *models.Order) []any { return []any{&o.Code} },
		// The status label, as in the Trạng thái column.
		GlobalSearchSubtitle: func(o *models.Order) string {
			for _, s := range orderStatuses {
				if s.value == o.Status {
					return s.label
				}
			}
			return ""
		},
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
				Note:       in.Note,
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
				"note":        in.Note,
				"placed_at":   in.PlacedAt,
			})
		}),
		HeaderActions: []tinoleaf.RecordAction[models.Order, models.User]{confirmOrder, cancelOrder},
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
	Note       *string            `json:"note"`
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
		rule.Field(&f.Note, rule.Max(1_000)),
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
	Note       validation.Sometimes[*string]            `json:"note"`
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
		rule.Field(&f.Note, rule.Max(1_000)),
		rule.Field(&f.PlacedAt, rule.Required),
	), nil
}
