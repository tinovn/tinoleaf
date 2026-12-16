// Package warehouse is the Shop's Bếp & Kho panel: orders to prepare and stock, for kitchen and stock staff
// and administrators.
package warehouse

import (
	"context"

	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/admin/resources"
	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/policies"
)

// docs:start warehouse-panel
// docs:start warehouse-chrome-color

// Panel is the Bếp & Kho panel at /warehouse.
func Panel() *tinoleaf.Panel[models.User] {
	return tinoleaf.NewPanel[models.User]("warehouse").
		Path("/warehouse").
		Brand("Bếp & Kho").
		BrandColor("#0f766e").
		ChromeColor("#134e4a").
		Locale(tinoleaf.Vi).
		Access(policies.ViewWarehouse).
		LoginGuard(policies.LoginGuard).
		Resource(PreparingOrders()).
		Resource(Stock())
}

// docs:end
// docs:end

// preparing is the orders waiting to be prepared: delivered, paid or cancelled orders leave the kitchen.
func preparing() *model.Builder[models.Order] {
	return model.Query[models.Order]().WhereEq("status", models.OrderStatusNew)
}

// PreparingOrders lists the orders to prepare, read-only: confirming, cancelling and editing orders happen in
// the admin panel.
func PreparingOrders() *tinoleaf.Resource[models.Order, models.User] {
	return &tinoleaf.Resource[models.Order, models.User]{
		Slug:        "orders",
		Icon:        schema.IconClipboard,
		Label:       "đơn cần chuẩn bị",
		PluralLabel: "Đơn cần chuẩn bị",
		// docs:start order-note-limit
		Table: func(o *models.Order) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&o.Code).Label("Đơn").Mono().Searchable()).
				Column(tinoleaf.NewNumberColumn(&o.ItemsCount).Label("Số món").Suffix("món")).
				Column(tinoleaf.NewTextColumn(&o.Note).Label("Ghi chú").Limit(40)).
				Column(resources.StatusBadge(o)).
				Column(tinoleaf.NewDateColumn(&o.PlacedAt).Label("Lúc đặt").Sortable()).
				DefaultSort(&o.PlacedAt, tinoleaf.Asc).
				ViewAction()
		},
		// docs:end
		Infolist: func(o *models.Order) *tinoleaf.Infolist {
			return tinoleaf.NewInfolist().Section(
				tinoleaf.NewInfolistSection("Đơn cần chuẩn bị").
					Columns(2).
					Entry(tinoleaf.NewTextEntry(&o.Code).Label("Mã đơn").Mono().Copyable()).
					Entry(tinoleaf.NewNumberEntry(&o.ItemsCount).Label("Số món").Suffix("món")).
					Entry(tinoleaf.NewDateEntry(&o.PlacedAt).Label("Đặt lúc")).
					Entry(
						tinoleaf.NewTextEntry(&o.Note).
							Label("Ghi chú").
							Placeholder("Không có").
							ColumnSpanFull(),
					),
			)
		},
		Query: func(context.Context, *models.User) *model.Builder[models.Order] {
			return preparing()
		},
		CanViewAny: policies.WarehouseViewAny,
		CanView:    policies.PreparingOrderView,
		CanCreate:  policies.WarehouseNone,
		CanUpdate:  policies.PreparingOrderChange,
		CanDelete:  policies.PreparingOrderChange,
		NavigationBadge: func(ctx context.Context, _ *models.User) (int64, error) {
			waiting, err := preparing().Count(ctx)
			return int64(waiting), err
		},
	}
}

// Stock lets staff change only how many of each product are in stock; names, prices and adding or deleting
// products happen in the admin panel.
func Stock() *tinoleaf.Resource[models.Product, models.User] {
	return &tinoleaf.Resource[models.Product, models.User]{
		Slug:        "stock",
		Icon:        schema.IconCube,
		Label:       "tồn kho",
		PluralLabel: "Tồn kho",
		// docs:start stock-filter-default
		Table: func(p *models.Product) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&p.Name).Label("Sản phẩm").Searchable().Sortable()).
				Column(tinoleaf.NewTextColumn(&p.SKU).Label("SKU").Mono().HideBelow(schema.BreakpointMd)).
				Column(tinoleaf.NewNumberColumn(&p.Stock).Label("Tồn kho").Suffix("cái").Sortable()).
				Filter(
					tinoleaf.NewTernaryFilter(&p.IsVisible).
						Label("Trên cửa hàng").
						TrueLabel("Đang hiện").
						FalseLabel("Đang ẩn").
						Default(true),
				).
				DefaultSort(&p.Stock, tinoleaf.Asc).
				EditAction()
		},
		// docs:end
		Form: func(p *models.Product) *tinoleaf.Form {
			return tinoleaf.NewForm().
				Field(tinoleaf.NewNumberInput(&p.Stock).Label("Tồn kho").Min(0).Suffix("cái").Required())
		},
		// Products not in the trash.
		Query: func(context.Context, *models.User) *model.Builder[models.Product] {
			return model.Query[models.Product]().WhereNull("deleted_at")
		},
		CanViewAny: policies.WarehouseViewAny,
		CanView:    policies.StockUpdate,
		CanCreate:  policies.WarehouseNone,
		CanUpdate:  policies.StockUpdate,
		CanDelete:  policies.StockDelete,
		Update: tinoleaf.UpdateWith(func(ctx context.Context, _ *models.User, p *models.Product, in StockUpdateInput) error {
			return model.Update(ctx, p, db.Values{"stock": in.Stock})
		}),
	}
}

// StockUpdateInput is the only field written from the Bếp & Kho panel.
type StockUpdateInput struct {
	Stock validation.Sometimes[int32] `json:"stock"`
}

// Rules validates the new stock.
func (f *StockUpdateInput) Rules() validation.Rules {
	return validation.For(f, rule.Field(&f.Stock, rule.Required, rule.Min(0), rule.Max(1_000_000)))
}
