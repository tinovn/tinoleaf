package admin

import (
	"context"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/cache"
	"go.laravel.com/date"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/policies"
)

const shiftHandoverCacheKey = "shop:shift_handover"

// ShiftHandoverInput holds the validated values of the shift handover note form on the shift-ops custom page.
type ShiftHandoverInput struct {
	Shift string `json:"shift"`
	Note  string `json:"note"`
}

// Rules validates the shift handover note submission.
func (in *ShiftHandoverInput) Rules() validation.Rules {
	return validation.For(
		in,
		rule.Field(&in.Shift, rule.Required, rule.In("morning", "evening")),
		rule.Field(&in.Note, rule.Required, rule.Max(500)),
	)
}

// docs:start custom-page-shift-ops

// ShiftOpsPage builds the standalone "Vận hành ca" (`shift-ops`) custom page combining live shift KPIs,
// a narrowed waiting-orders table, a cache-backed handover form, and a header action.
func ShiftOpsPage(orders orderResource, products productResource) *tinoleaf.CustomPage[models.User] {
	return tinoleaf.NewCustomPage[models.User]("shift-ops", "Vận hành ca").
		Icon(schema.IconActivity).
		Description("Đơn cần xử lý ngay trong ca và sổ bàn giao giữa các ca trực.").
		CanAccess(policies.ViewPanel).
		NavigationBadge(func(ctx context.Context, user *models.User) (int64, error) {
			if err := orders.CanViewAny(ctx, user); err != nil {
				return 0, nil
			}
			pending, err := orders.Query(ctx, user).Where("status", "=", models.OrderStatusNew).Count(ctx)
			return int64(pending), err
		}).
		HeaderAction(
			tinoleaf.NewHeaderAction[models.User]("ping-kitchen", "Nhắc bếp nhận đơn").
				Icon(schema.IconBell).
				Color(schema.ColorInfo).
				CanRun(policies.OrderViewAny).
				Handle(func(tinoleaf.ActionContext[models.User]) (tinoleaf.ActionOutcome, error) {
					return tinoleaf.ActionSuccess("Đã gửi nhắc nhở tới quầy bếp"), nil
				}),
		).
		Widgets("shift-kpis", ShiftSummaryWidget(orders, products)).
		Table(
			tinoleaf.NewPageTable[models.Order, models.User]("urgent-orders", "Đơn chờ xác nhận", orders).
				Description("Chỉ hiện đơn ở trạng thái Chờ xử lý thuộc phạm vi của bạn.").
				Narrow(func(q *model.Builder[models.Order], _ *models.User) *model.Builder[models.Order] {
					return q.Where("status", "=", models.OrderStatusNew)
				}).
				Table(func(o *models.Order) *tinoleaf.Table {
					return tinoleaf.NewTable().
						Column(tinoleaf.NewTextColumn(&o.Code).Label("Mã đơn").Mono()).
						Column(
							tinoleaf.BelongsTo(
								tinoleaf.NewTextColumn(&o.CustomerID).Label("Khách hàng"),
								func(c *models.Customer) *string { return &c.Name },
							),
						).
						Column(tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng").VND()).
						ViewAction().
						PerPage(10)
				}),
		).
		Form(
			tinoleaf.NewPageForm[ShiftHandoverInput, models.User]("handover-note", "Sổ bàn giao ca").
				SubmitLabel("Lưu bàn giao").
				CanSave(policies.OrderViewAny).
				Form(func(f *tinoleaf.Form) *tinoleaf.Form {
					return f.Section(
						tinoleaf.NewSection("Ghi chú ca hiện tại").
							Columns(2).
							Field(
								tinoleaf.NewInputSelect("shift", "Ca trực").
									Option("morning", "Ca sáng").
									Option("evening", "Ca tối").
									Required(),
							).
							Field(
								tinoleaf.NewInputTextarea("note", "Nội dung bàn giao").
									Rows(3).
									MaxLength(500).
									Required(),
							),
					)
				}).
				Fill(func(ctx tinoleaf.PageFormContext[models.User]) (map[string]any, error) {
					saved, ok, err := cache.Get[ShiftHandoverInput](ctx, shiftHandoverCacheKey)
					if err != nil {
						return nil, err
					}
					if ok {
						return map[string]any{
							"shift": saved.Shift,
							"note":  saved.Note,
						}, nil
					}
					return map[string]any{
						"shift": "morning",
						"note":  "",
					}, nil
				}).
				Save(func(ctx tinoleaf.PageFormContext[models.User], in ShiftHandoverInput) (tinoleaf.ActionOutcome, error) {
					if err := cache.Put(ctx, shiftHandoverCacheKey, in, 24*time.Hour); err != nil {
						return tinoleaf.ActionOutcome{}, err
					}
					return tinoleaf.ActionSuccess("Đã lưu sổ bàn giao ca"), nil
				}),
		)
}

// docs:end

// ShiftSummaryWidget shows live counts for new orders, low-stock products, and today's revenue in the panel timezone.
func ShiftSummaryWidget(orders orderResource, products productResource) *tinoleaf.StatsWidget[models.User] {
	return tinoleaf.NewStatsWidget[models.User]("shift-summary").
		Span(schema.WidgetSpanFull).
		CanView(func(ctx context.Context, u *models.User) error {
			for _, can := range []auth.Ability[models.User]{orders.CanViewAny, products.CanViewAny} {
				if err := can(ctx, u); err != nil {
					return err
				}
			}
			return nil
		}).
		Stat(
			tinoleaf.StatNumber("Đơn mới trong ca", func(ctx widgetContext) (tinoleaf.StatValue, error) {
				n, err := orders.Query(ctx, ctx.User).Where("status", "=", models.OrderStatusNew).Count(ctx)
				if err != nil {
					return tinoleaf.StatValue{}, err
				}
				return tinoleaf.Value(n), nil
			}).Icon(schema.IconClipboard).Color(schema.ColorInfo),
		).
		Stat(
			tinoleaf.StatNumber("Tồn kho sắp hết", func(ctx widgetContext) (tinoleaf.StatValue, error) {
				low, err := products.Query(ctx, ctx.User).Where("stock", "<", lowStock).Count(ctx)
				if err != nil {
					return tinoleaf.StatValue{}, err
				}
				return tinoleaf.Value(low), nil
			}).Icon(schema.IconCube).Color(schema.ColorWarning),
		).
		Stat(
			tinoleaf.StatMoney("Doanh thu hôm nay", func(ctx widgetContext) (tinoleaf.StatValue, error) {
				now := date.Now(ctx).In(ctx.Timezone)
				todayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, ctx.Timezone)
				tomorrowStart := todayStart.AddDate(0, 0, 1)
				sum, err := orders.Query(ctx, ctx.User).
					Where("placed_at", ">=", todayStart).
					Where("placed_at", "<", tomorrowStart).
					WhereIn("status", []models.OrderStatus{models.OrderStatusNew, models.OrderStatusShip, models.OrderStatusPaid}).
					Sum[int64](ctx, "total")
				if err != nil {
					return tinoleaf.StatValue{}, err
				}
				return tinoleaf.Value(sum), nil
			}).Icon(schema.IconCoins).Color(schema.ColorSuccess),
		)
}
