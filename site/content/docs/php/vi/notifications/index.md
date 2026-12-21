---
title: Thông báo
navTitle: Tổng quan
sectionTitle: Thông báo
description: Phân biệt thông báo tức thời (Toast) với hộp thư thông báo bền vững trên Topbar và Drawer, kèm cách bật trên Panel, tạo bảng TinoleafMigrations và gửi PanelNotification trong PHP.
order: 88
---

Tinoleaf tách rõ hai cơ chế thông báo: **thông báo tức thời (`ActionOutcome` → `Toast`)** cho phản hồi ngay sau thao tác lưu/xoá/action, và **trung tâm thông báo bền vững (`databaseNotifications()` → nút chuông + ngăn kéo `Drawer`)** lưu trong bảng `tinoleaf_notifications` theo từng `(panel_id, recipient_id)`.

## Thông báo tức thời và hộp thư bền vững {#phan-biet-hai-loai}

| Tiêu chí | Thông báo tức thời (`ActionOutcome` → `Toast`) | Hộp thư bền vững (`databaseNotifications()` → chuông + `Drawer`) |
| --- | --- | --- |
| Trạng thái | Có sẵn cho mọi panel khi lưu, xoá hoặc chạy action | Tuỳ chọn bật theo từng panel qua `->databaseNotifications()` |
| Lưu trữ | Không lưu CSDL; trả trực tiếp trong `ActionResult.notification` | Lưu bảng `tinoleaf_notifications` theo `(panel_id, recipient_id)` |
| Hiển thị | Thẻ `Toast` ở góc dưới phải (tự ẩn sau 5 giây, riêng `danger` giữ đến khi đóng) | Nút chuông trên `Topbar` kèm số chưa đọc và ngăn kéo `Drawer` bên phải |
| Tồn tại qua tải lại trang | Không | Có, đồng bộ giữa các lần tải trang và thiết bị |

Với thông báo tức thời sau custom action, handler trả `ActionOutcome` ở bốn mức (`success`, `warning`, `danger`, `info`):

```php check="ActionOutcome"
return ActionOutcome::success('Đã xác nhận đơn hàng')
    ->withBody('Đơn đã chuyển sang trạng thái Đang giao.');
```

:::preview toast

## Bật trung tâm thông báo trên `Panel` {#bat-tren-panel}

Mặc định panel **không** bật hộp thư thông báo (ba endpoint `/_notifications` trả `404`). Để bật trên `Panel`:

```php file="app/Providers/AdminPanelProvider.php" check="Panel"
$panel
    ->databaseNotifications()
    ->notificationsPollSeconds(60); // Tuỳ chọn: 30..300 giây, chỉ poll khi tab đang hiện
```

> [!NOTE]
> Khi không đặt `notificationsPollSeconds()`, giao diện vẫn tự cập nhật số chưa đọc mỗi lần chuyển trang, tải lại `_schema`, mở ngăn kéo hoặc đánh dấu đã đọc mà không gửi request nền theo chu kỳ.

## Tạo bảng thông báo bằng migration {#tao-bang-migration}

Tạo một migration gọi `TinoleafMigrations::createNotificationsTable()` rồi chạy `php artisan migrate`:

```php file="database/migrations/2026_12_17_000001_create_tinoleaf_notifications_table.php" check="TinoleafMigrations"
use Illuminate\Database\Migrations\Migration;
use Tinoleaf\Database\TinoleafMigrations;

return new class extends Migration
{
    public function up(): void
    {
        TinoleafMigrations::createNotificationsTable();
    }

    public function down(): void
    {
        TinoleafMigrations::dropNotificationsTable();
    }
};
```

```sh
php artisan migrate
```

## Gửi thông báo vào hộp thư (`PanelNotification`) {#gui-thong-bao}

Dùng `Tinoleaf\Notifications\PanelNotification` với một trong bốn mức `Tinoleaf\Schema\NotificationStatus` (`Success`, `Warning`, `Danger`, `Info`):

```php check="PanelNotification,NotificationStatus"
use Tinoleaf\Notifications\PanelNotification;
use Tinoleaf\Schema\NotificationStatus;

PanelNotification::make(NotificationStatus::Success, 'Đơn 10467 đã thanh toán')
    ->body('Khách Bùi Bảo, 190.000 đ')
    ->href('/admin/orders/10467/edit')
    ->send('admin', $user);
```

## Luật đường dẫn nội bộ cho `href` {#luat-href}

Để chặn chuyển hướng mở (Open Redirect), cả `PanelNotification::send()` lẫn bộ hiển thị chỉ chấp nhận đường dẫn tương đối bắt đầu bằng đúng một dấu `/` (ví dụ `'/admin/orders/10467/edit'`). Mọi chuỗi bắt đầu bằng `http://`, `https://`, `//`, `javascript:` hoặc chứa `\` bị từ chối bằng ngoại lệ ngay lúc ghi.

## Hợp đồng HTTP {#hop-dong-http}

| Method & URI | Quyền và cô lập | Query / thân gửi | Thành công | Mã lỗi |
| --- | --- | --- | --- | --- |
| `GET {path}/_notifications` | Panel (`access` + `loginGuard`), lọc cứng `(panel_id, user_id)` | `unread_only=true\|false` | `200 NotificationsListResponse` | `401`, `403`, `404`, `422` |
| `POST {path}/_notifications/{id}/read` | Panel + CSRF + `_me` + đúng chủ sở hữu | `{}` | `200 NotificationsUnreadCount` | `401`, `403`, `404` |
| `POST {path}/_notifications/read-all` | Panel + CSRF + `_me` | `{}` | `200 NotificationsUnreadCount` (`{"unread_count":0}`) | `401`, `403`, `404` |

:::cards
- actions/custom-actions | Thao tác tự định nghĩa | Trả thông báo tức thời `ActionOutcome` sau khi xử lý action.
- panels | Panel | Xem toàn bộ phương thức cấu hình `Panel` và múi giờ `timezone`.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Quy tắc CSRF, kiểm phiên `_me` và định dạng JSON của schema v1.
:::
