//! Tạo thông báo mẫu cho hộp thư panel `admin` khi chạy `shop:demo-users`.

use laravel::model::model;
use tinoleaf::notifications::PanelNotification;

use crate::config::admin::Admin;
use crate::models::{Order, User};

#[model(table = "tinoleaf_notifications")]
struct ExistingNotification {
    pub id: u64,
    pub panel_id: String,
    pub recipient_id: String,
}

/// Tạo 2 thông báo chưa đọc cho `user` trên panel `admin` (một thông báo dẫn tới trang xem đơn hàng
/// mới nhất) nếu người dùng chưa có thông báo nào của panel này.
///
/// Thư viện Tinoleaf chưa xuất API công khai để đánh dấu thông báo đã đọc, nên hàm chỉ tạo 2 thông
/// báo chưa đọc.
pub async fn seed_demo_notifications(user: &User) -> laravel::Result<()> {
    let recipient_id = user.id.to_string();
    let existing = ExistingNotification::query()
        .filter(ExistingNotification::panel_id.eq("admin"))
        .filter(ExistingNotification::recipient_id.eq(recipient_id.as_str()))
        .count()
        .await?;
    if existing > 0 {
        return Ok(());
    }

    let base = laravel::config().section::<Admin>().normalized_path();
    PanelNotification::warning("Tiramisu hộp đã hết tồn kho")
        .body("Sản phẩm BK-0188 hiện còn 0 cái, cần nhập thêm.")
        .href(format!("{base}/products?q=BK-0188"))
        .send("admin", user)
        .await?;

    let latest_order = Order::query()
        .order_by(Order::placed_at.desc())
        .order_by(Order::id.desc())
        .first()
        .await?;
    if let Some(order) = latest_order {
        PanelNotification::success(format!("Đơn hàng mới #{}", order.code))
            .body("Đơn mới đang chờ xác nhận và giao hàng.")
            .href(format!("{base}/orders/{}", order.id))
            .send("admin", user)
            .await?;
    } else {
        PanelNotification::info("Hộp thư thông báo đã sẵn sàng")
            .body("Các cập nhật đơn hàng mới sẽ xuất hiện tại đây.")
            .href(format!("{base}/orders"))
            .send("admin", user)
            .await?;
    }

    Ok(())
}

/// Gọi [`seed_demo_notifications`] cho người dùng có `email` tương ứng nếu tồn tại.
pub async fn seed_for_email(email: &str) -> laravel::Result<()> {
    if let Some(user) = User::query().filter(User::email.eq(email)).first().await? {
        seed_demo_notifications(&user).await?;
    }
    Ok(())
}
