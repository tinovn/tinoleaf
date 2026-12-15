---
title: Thông báo
navTitle: Tổng quan
sectionTitle: Thông báo
description: Phân biệt thông báo tức thời (Toast) với trung tâm thông báo bền vững trên Topbar và Drawer, kèm cách bật trên Panel, tạo bảng bằng migration, gửi NewPanelNotification và quy tắc href nội bộ trong Go.
order: 88
---

Tinoleaf tách rõ hai cơ chế thông báo để không làm gián đoạn công việc của người vận hành: **thông báo tức thời (`Notification` → `Toast`)** cho phản hồi ngay sau thao tác lưu/xoá/action, và **trung tâm thông báo bền vững (`DatabaseNotifications` → nút chuông + ngăn kéo `Drawer`)** lưu trong cơ sở dữ liệu theo từng panel và từng người dùng.

## Thông báo tức thời và hộp thư bền vững {#phan-biet-hai-loai}

| Tiêu chí | Thông báo tức thời (`Notification` → `Toast`) | Hộp thư bền vững (`DatabaseNotifications` → chuông + `Drawer`) |
| --- | --- | --- |
| Trạng thái triển khai | Có sẵn cho mọi panel khi lưu, xoá hoặc chạy custom action | Tuỳ chọn bật theo từng panel qua `.DatabaseNotifications()` |
| Nơi lưu trữ | Không lưu CSDL; trả trực tiếp trong `ActionResult.notification` | Lưu bảng `tinoleaf_notifications` theo `(panel_id, recipient_id)` |
| Cách hiển thị | Thẻ `Toast` ở góc dưới phải (tự ẩn sau 5 giây, riêng `danger` giữ đến khi đóng) | Nút chuông trên `Topbar` kèm huy hiệu số chưa đọc và ngăn kéo `Drawer` bên phải |
| Tồn tại qua tải lại trang | Không | Có, đồng bộ giữa các lần tải trang và thiết bị |
| Trường hợp sử dụng | Xác nhận kết quả ngay sau thao tác người dùng vừa bấm | Sự kiện bất đồng bộ từ đơn hàng mới, job nền, thanh toán, cảnh báo tồn kho |

Với thông báo tức thời sau custom action, handler trả `ActionOutcome` với bốn mức (`ActionSuccess`, `ActionWarning`, `ActionDanger`, `ActionInfo`):

```go check="ActionSuccess,WithBody"
return tinoleaf.ActionSuccess("Đã xác nhận đơn hàng").
	WithBody("Đơn đã chuyển sang trạng thái Đang giao."), nil
```

:::preview toast

## Bật trung tâm thông báo trên `Panel` {#bat-tren-panel}

Mặc định panel **không** bật trung tâm thông báo: máy chủ bỏ khoá `Page.notifications`, thanh trên không vẽ nút chuông và cả ba đường `/_notifications` trả `404`. Để bật trên `Panel`:

| Phương thức trên `*Panel[U]` | Mặc định | Công dụng |
| --- | --- | --- |
| `tinoleaf.NewPanel[User]("admin").DatabaseNotifications()` | Tắt | Bật hộp thư thông báo cho panel, gắn `Page.notifications` (`unread_count`) vào mọi phản hồi `_schema` và mở ba endpoint `/_notifications` |
| `.NotificationsPollSeconds(60)` | Không poll | Tuỳ chọn đặt chu kỳ làm mới hộp thư trên trình duyệt từ `30` đến `300` giây; chỉ chạy khi `document.visibilityState === "visible"` |

> [!NOTE]
> Khi không đặt `.NotificationsPollSeconds(..)`, giao diện vẫn tự cập nhật số chưa đọc mỗi lần người vận hành chuyển trang hoặc tải lại `_schema`, và mỗi lần mở ngăn kéo hay đánh dấu đã đọc, mà không gửi yêu cầu nền theo chu kỳ.

## Tạo bảng thông báo bằng migration {#tao-bang-migration}

Khi bật `.DatabaseNotifications()`, thêm một migration trong ứng dụng gọi trực tiếp `tinoleaf.CreateNotificationsTable(ctx)`:

1. Thêm mục migration `{Name: "2026_12_17_000001_create_tinoleaf_notifications_table", Run: func(ctx context.Context) error { return tinoleaf.CreateNotificationsTable(ctx) }}` vào danh sách migration của ứng dụng.
2. Chạy `go run . migrate` như mọi migration thông thường khác.

Panel không bật `.DatabaseNotifications()` không cần thêm migration hay bảng này.

## Gửi thông báo vào hộp thư {#gui-thong-bao}

Tạo thông báo bằng `tinoleaf.NewPanelNotification` với một trong bốn mức `schema.NotificationStatus` (`schema.NotificationSuccess`, `schema.NotificationWarning`, `schema.NotificationDanger`, `schema.NotificationInfo`) rồi gọi `.Send(...)`:

- Ví dụ đầy đủ: `tinoleaf.NewPanelNotification(schema.NotificationSuccess, "Đơn 10467 đã thanh toán").Body("Khách Bùi Bảo, 190.000 đ").Href("/admin/orders/10467/edit").Send(ctx, "admin", user)`

| Thành phần | Bắt buộc | Mô tả |
| --- | --- | --- |
| `tinoleaf.NewPanelNotification(status, title)` | Có | Khởi tạo thông báo với `schema.NotificationSuccess`, `NotificationWarning`, `NotificationDanger` hoặc `NotificationInfo` |
| `.Body("...")` | Tuỳ chọn | Dòng mô tả chi tiết hiển thị dưới tiêu đề bên trong ngăn kéo |
| `.Href("/admin/...")` | Tuỳ chọn | Đường dẫn nội bộ mở khi người dùng bấm vào mục thông báo |
| `.Send(ctx, "admin", user)` | Có | Lưu thông báo gắn cứng với mã panel `"admin"` và định danh của `user`; trả `error` nếu `href` không hợp lệ |

## Luật đường dẫn nội bộ cho `href` {#luat-href}

Để chặn chuyển hướng mở (Open Redirect), cả máy chủ lẫn bộ hiển thị đều siết chặt trường `href`:

- **Chỉ chấp nhận đường dẫn nội bộ bắt đầu bằng một dấu `/` duy nhất** (ví dụ `"/admin/orders/10467/edit"`).
- **Từ chối mọi URL ngoài miền hoặc hai gạch chéo đầu:** chuỗi bắt đầu bằng `"http://"`, `"https://"`, `"//"`, `"javascript:"` hoặc chứa ký tự gạch chéo ngược `\` đều khiến `.Send(..)` trả `error` ngay lúc ghi.
- **Phía trình duyệt kiểm lại độc lập:** khi bấm mục thông báo có `href` hợp lệ (bắt đầu bằng `/` và không bắt đầu bằng `//`), bộ hiển thị đánh dấu đã đọc, đóng `Drawer` và điều hướng SPA tới `href`. Nếu mục không có `href` hoặc `href` không hợp lệ, cú bấm chỉ đánh dấu đã đọc và bỏ qua điều hướng.

## Giao diện `Topbar`, ngăn kéo `Drawer` và hợp đồng HTTP {#giao-dien-va-hop-dong}

Bộ hiển thị React dùng chung vẽ hộp thư bằng các thành phần chuẩn của Tino Design System v2 mà không bật popup tự động:

- **Nút chuông trên `Topbar`:** dùng `IconButton` nhãn `"Thông báo"` với biểu tượng `DuoIcon` `bell`; huy hiệu chỉ hiển thị khi `unread_count > 0` và cập nhật đồng bộ sau mọi phản hồi danh sách, đánh dấu từng mục hoặc đánh dấu hết.
- **Ngăn kéo `Drawer`:** gồm thanh lọc `Segmented` (`Tất cả` / `Chưa đọc`), nút ghost cỡ nhỏ `Đánh dấu đã đọc hết` (chỉ bật khi còn thông báo chưa đọc) và phím `Escape` đóng ngăn kéo đồng thời trả focus về nút chuông.
- **Bốn trạng thái đầy đủ:** khung xương `Skeleton` 3 dòng khi tải lần đầu, `EmptyState` (`"Chưa có thông báo nào"` / `"Không còn thông báo chưa đọc"`), `ErrorState` kèm nút `Thử lại`, và danh sách mục có `StatusDot` theo `status`, chấm `bg-brand` cùng tiêu đề đậm cho mục chưa đọc (chữ `text-ink-2` cho mục đã đọc) và thời gian định dạng theo `panel.timezone`.
- **Polling tôn trọng trạng thái tab:** khi `poll_seconds` được cấu hình, bộ hiển thị chỉ gửi yêu cầu làm mới khi `document.visibilityState === "visible"`, tự tạm dừng lúc tab ẩn và chạy lại khi tab hiện.

| Method & URI | Quyền và cô lập | Query / thân gửi | Thành công | Mã lỗi |
| --- | --- | --- | --- | --- |
| `GET {path}/_notifications` | Panel (`Access` + `LoginGuard`), lọc cứng `(panel_id, user_id)` | `unread_only=true\|false` | `200 NotificationsListResponse` | `401`, `403`, `404`, `422` |
| `POST {path}/_notifications/{id}/read` | Panel + CSRF + kiểm `_me` + chủ sở hữu `(panel_id, user_id)` | `{}` | `200 NotificationsUnreadCount` | `401`, `403`, `404` |
| `POST {path}/_notifications/read-all` | Panel + CSRF + kiểm `_me` | `{}` | `200 NotificationsUnreadCount` (`{"unread_count":0}`) | `401`, `403`, `404` |

```json
{
  "unread_count": 1,
  "items": [
    {
      "id": "019b2a10-0001-7000-8000-000000000001",
      "status": "success",
      "title": "Đơn 10467 đã thanh toán",
      "body": "Khách Bùi Bảo, 190.000 đ",
      "href": "/admin/orders/10467/edit",
      "read": false,
      "created_at": "2026-12-16T08:15:00+07:00"
    }
  ]
}
```

:::cards
- actions/custom-actions | Thao tác tự định nghĩa | Trả thông báo tức thời `ActionOutcome` sau khi xử lý action.
- panels | Panel | Xem toàn bộ phương thức cấu hình `NewPanel` và múi giờ `Timezone`.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Quy tắc CSRF, kiểm phiên `_me` và định dạng JSON của schema v1.
:::
