---
title: Thông báo
navTitle: Tổng quan
sectionTitle: Thông báo
description: Phân biệt thông báo tức thời (Toast) với trung tâm thông báo bền vững trên Topbar và Drawer, kèm cách bật trên Panel, tạo bảng bằng migration, gửi PanelNotification và quy tắc href nội bộ trong Rust.
order: 88
---

Tinoleaf tách rõ hai cơ chế thông báo để không che màn hình làm việc của người vận hành: **thông báo tức thời (`Notification` → `Toast`)** cho phản hồi ngay sau thao tác lưu/xoá/action, và **trung tâm thông báo bền vững (`database_notifications` → nút chuông + ngăn kéo `Drawer`)** lưu trong cơ sở dữ liệu theo từng panel và từng người dùng.

## Thông báo tức thời và hộp thư bền vững {#phan-biet-hai-loai}

| Tiêu chí | Thông báo tức thời (`Notification` → `Toast`) | Hộp thư bền vững (`database_notifications` → chuông + `Drawer`) |
| --- | --- | --- |
| Trạng thái triển khai | Có sẵn cho mọi panel khi lưu, xoá hoặc chạy custom action | Tuỳ chọn bật theo từng panel qua `.database_notifications()` |
| Nơi lưu trữ | Không lưu CSDL; trả trực tiếp trong `ActionResult.notification` | Lưu bảng `tinoleaf_notifications` theo `(panel_id, recipient_id)` |
| Cách hiển thị | Thẻ `Toast` ở góc dưới phải (tự ẩn sau 5 giây, riêng `danger` giữ đến khi đóng) | Nút chuông trên `Topbar` kèm huy hiệu số chưa đọc và ngăn kéo `Drawer` bên phải |
| Tồn tại qua tải lại trang | Không | Có, đồng bộ giữa các lần tải trang và thiết bị |
| Trường hợp sử dụng | Xác nhận kết quả ngay sau thao tác người dùng vừa bấm | Sự kiện bất đồng bộ từ đơn hàng mới, job nền, thanh toán, cảnh báo tồn kho |

Với thông báo tức thời sau custom action, handler trả `ActionOutcome` với bốn mức (`ActionOutcome::success`, `warning`, `danger`, `info`):

```rust check="ActionOutcome,success,body"
Ok(ActionOutcome::success("Đã xác nhận đơn hàng")
    .body("Đơn đã chuyển sang trạng thái Đang giao."))
```

:::preview toast

## Bật trung tâm thông báo trên `Panel` {#bat-tren-panel}

Mặc định panel **không** bật trung tâm thông báo: máy chủ bỏ khoá `Page.notifications`, thanh trên không vẽ nút chuông và cả ba đường `/_notifications` trả `404`. Để bật trên `Panel`:

| Phương thức trên `Panel` | Mặc định | Công dụng |
| --- | --- | --- |
| `Panel::make("admin").database_notifications()` | Tắt | Bật hộp thư thông báo cho panel, gắn `Page.notifications` (`unread_count`) vào mọi phản hồi `_schema` và mở ba endpoint `/_notifications` |
| `.notifications_poll_seconds(60)` | Không poll | Tuỳ chọn đặt chu kỳ làm mới hộp thư trên trình duyệt từ `30` đến `300` giây; chỉ chạy khi `document.visibilityState === "visible"` |

> [!NOTE]
> Khi không đặt `.notifications_poll_seconds(..)`, giao diện vẫn tự cập nhật số chưa đọc mỗi lần người vận hành chuyển trang hoặc tải lại `_schema`, và mỗi lần mở ngăn kéo hay đánh dấu đã đọc, mà không gửi yêu cầu nền theo chu kỳ.

## Tạo bảng thông báo bằng migration {#tao-bang-migration}

Khi bật `.database_notifications()`, tạo một tệp migration trong ứng dụng và gọi trực tiếp hàm trợ giúp `tinoleaf::notifications::create_table(tx).await` của Tinoleaf:

1. Tạo tệp migration, ví dụ `database/migrations/2026_12_17_000001_create_tinoleaf_notifications_table.rs`.
2. Trong hàm migration, gọi `pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> { tinoleaf::notifications::create_table(tx).await }`.
3. Đăng ký migration đó trong danh sách migration của ứng dụng rồi chạy `cargo run -- migrate` như các bảng bình thường khác.

Panel không bật `.database_notifications()` không cần thêm migration hay bảng này.

## Gửi thông báo vào hộp thư {#gui-thong-bao}

Import `use tinoleaf::notifications::PanelNotification;` và tạo thông báo theo bốn mức trạng thái (`PanelNotification::success`, `PanelNotification::warning`, `PanelNotification::danger`, `PanelNotification::info`) rồi gửi tới đúng `panel_id` và người nhận:

- Ví dụ đầy đủ: `PanelNotification::success("Đơn 10467 đã thanh toán").body("Khách Bùi Bảo, 190.000 đ").href("/admin/orders/10467/edit").send("admin", &user).await?`

| Thành phần | Bắt buộc | Mô tả |
| --- | --- | --- |
| `PanelNotification::success(title)` | Có (chọn 1 trong 4 mức) | Khởi tạo thông báo với trạng thái `success`, `warning`, `danger` hoặc `info` (tương ứng `::warning`, `::danger`, `::info`) |
| `.body("...")` | Tuỳ chọn | Dòng mô tả chi tiết hiển thị dưới tiêu đề bên trong ngăn kéo |
| `.href("/admin/...")` | Tuỳ chọn | Đường dẫn nội bộ mở khi người dùng bấm vào mục thông báo |
| `.send("admin", &user).await?` | Có | Lưu thông báo gắn cứng với mã panel `"admin"` và định danh của `&user`; trả lỗi nếu `href` không hợp lệ |

## Luật đường dẫn nội bộ cho `href` {#luat-href}

Để chặn chuyển hướng mở (Open Redirect), cả máy chủ lẫn bộ hiển thị đều siết chặt trường `href`:

- **Chỉ chấp nhận đường dẫn nội bộ bắt đầu bằng một dấu `/` duy nhất** (ví dụ `"/admin/orders/10467/edit"`).
- **Từ chối mọi URL ngoài miền hoặc hai gạch chéo đầu:** chuỗi bắt đầu bằng `"http://"`, `"https://"`, `"//"`, `"javascript:"` hoặc chứa ký tự gạch chéo ngược `\` đều khiến `.send(..)` trả lỗi ngay lúc ghi.
- **Phía trình duyệt kiểm lại độc lập:** khi bấm mục thông báo có `href` hợp lệ (bắt đầu bằng `/` và không bắt đầu bằng `//`), bộ hiển thị đánh dấu đã đọc, đóng `Drawer` và điều hướng SPA tới `href`. Nếu mục không có `href` hoặc `href` không hợp lệ, cú bấm chỉ đánh dấu đã đọc và bỏ qua điều hướng.

## Giao diện `Topbar`, ngăn kéo `Drawer` và hợp đồng HTTP {#giao-dien-va-hop-dong}

Bộ hiển thị React vẽ hộp thư bằng các thành phần chuẩn của Tino Design System v2 mà không bật popup tự động:

- **Nút chuông trên `Topbar`:** dùng `IconButton` nhãn `"Thông báo"` với biểu tượng `DuoIcon` `bell`; huy hiệu chỉ hiển thị khi `unread_count > 0` và cập nhật đồng bộ sau mọi phản hồi danh sách, đánh dấu từng mục hoặc đánh dấu hết.
- **Ngăn kéo `Drawer`:** gồm thanh lọc `Segmented` (`Tất cả` / `Chưa đọc`), nút ghost cỡ nhỏ `Đánh dấu đã đọc hết` (chỉ bật khi còn thông báo chưa đọc) và phím `Escape` đóng ngăn kéo đồng thời trả focus về nút chuông.
- **Bốn trạng thái đầy đủ:** khung xương `Skeleton` 3 dòng khi tải lần đầu, `EmptyState` (`"Chưa có thông báo nào"` / `"Không còn thông báo chưa đọc"`), `ErrorState` kèm nút `Thử lại`, và danh sách mục có `StatusDot` theo `status`, chấm `bg-brand` cùng tiêu đề đậm cho mục chưa đọc (chữ `text-ink-2` cho mục đã đọc) và thời gian định dạng theo `panel.timezone`.
- **Polling tôn trọng trạng thái tab:** khi `poll_seconds` được cấu hình, bộ hiển thị chỉ gửi yêu cầu làm mới khi `document.visibilityState === "visible"`, tự tạm dừng lúc tab ẩn và chạy lại khi tab hiện.

| Method & URI | Quyền và cô lập | Query / thân gửi | Thành công | Mã lỗi |
| --- | --- | --- | --- | --- |
| `GET {path}/_notifications` | Panel (`access` + `login_guard`), lọc cứng `(panel_id, user_id)` | `unread_only=true\|false` | `200 NotificationsListResponse` | `401`, `403`, `404`, `422` |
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
- panels | Panel | Xem toàn bộ phương thức cấu hình `Panel` và múi giờ `timezone`.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Quy tắc CSRF, kiểm phiên `_me` và định dạng JSON của schema v1.
:::
