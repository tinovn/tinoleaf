package commands

import (
	"context"
	"fmt"

	"go.laravel.com/db"
	"go.laravel.com/model"

	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/schema"

	"github.com/tinovn/tinoleaf/go/examples/shop/models"
	"github.com/tinovn/tinoleaf/go/examples/shop/services"
)

// SeedDemoNotifications creates 2 unread panel "admin" notifications for user (one pointing to the
// newest order's view page) when user has no notifications in that panel yet.
//
// Tinoleaf exposes no public API to mark a notification as read, so this seeds only the 2 unread items.
func SeedDemoNotifications(ctx context.Context, user models.User) error {
	existing, err := db.Table(tinoleaf.NotificationsTable).
		Where("panel_id", "=", "admin").
		Where("recipient_id", "=", user.AuthIdentifier()).
		Count(ctx)
	if err != nil {
		return err
	}
	if existing > 0 {
		return nil
	}

	base := services.AdminPathOf(ctx)
	if err := tinoleaf.NewPanelNotification(schema.NotificationWarning, "Tiramisu hộp đã hết tồn kho").
		Body("Sản phẩm BK-0188 hiện còn 0 cái, cần nhập thêm.").
		Href(base+"/products?q=BK-0188").
		Send(ctx, "admin", user); err != nil {
		return err
	}

	latest, err := model.Query[models.Order]().
		OrderByDesc("placed_at").
		OrderByDesc("id").
		First(ctx)
	if err == nil {
		return tinoleaf.NewPanelNotification(schema.NotificationSuccess, fmt.Sprintf("Đơn hàng mới #%s", latest.Code)).
			Body("Đơn mới đang chờ xác nhận và giao hàng.").
			Href(fmt.Sprintf("%s/orders/%d", base, latest.ID)).
			Send(ctx, "admin", user)
	}
	if !db.IsNotFound(err) {
		return err
	}
	return tinoleaf.NewPanelNotification(schema.NotificationInfo, "Hộp thư thông báo đã sẵn sàng").
		Body("Các cập nhật đơn hàng mới sẽ xuất hiện tại đây.").
		Href(base+"/orders").
		Send(ctx, "admin", user)
}

func seedDemoNotificationsForEmail(ctx context.Context, email string) error {
	user, err := model.Query[models.User]().WhereEq("email", email).First(ctx)
	if err != nil {
		if db.IsNotFound(err) {
			return nil
		}
		return err
	}
	return SeedDemoNotifications(ctx, user)
}
