---
title: Dải lối tắt và góc nhìn đã lưu
navTitle: Lối tắt & tab đếm
groupTitle: Hướng dẫn
description: Gộp các tab lọc định sẵn TableTab có huy hiệu số đếm bất đồng bộ và các lối tắt cá nhân hoặc chia sẻ nhóm SavedViews vào một dải PageTabs duy nhất trong Go.
order: 52.5
---

Trên các bảng vận hành nhiều trạng thái như đơn hàng hay kho hàng, Tinoleaf gộp cả hai nhu cầu vào **một dải `"Lối tắt"` duy nhất** (`PageTabs`): bên trái là các tab lọc định sẵn `TableTab` của lập trình viên (có huy hiệu đếm tải bất đồng bộ từ `GET {path}/_tab-counts/{resource}` không bao giờ chặn bảng `_rows`), nối tiếp ngay trên cùng dải đó là các lối tắt đã lưu của nhóm và của từng cá nhân (`SavedViews`). Khi người dùng thêm điều kiện lọc làm trạng thái khác với tab đang đứng, nút mảnh **`+ Lưu lối tắt`** tự hiện ở cuối dải.

:::showcase table-shortcuts

## Bật `SavedViews` và migration trên Panel {#bat-saved-views}

Đăng ký migration dựng sẵn `tinoleaf.CreateSavedViewsTable` (bảng `tinoleaf_saved_views`) trong `database/migrations/migrations.go`, rồi bật `.SavedViews(..)` trên `*tinoleaf.Panel[U]`. Quyền `.CanShare(..)` mặc định là **từ chối (`false`)**: nhân viên thường vẫn tạo/sửa/xoá được lối tắt cá nhân, còn lối tắt chia sẻ cho cả nhóm chỉ mở khi `auth.Ability[U]` cho phép:

```go check="NewPanel,NewSavedViews,SavedViews,CanShare,CreateSavedViewsTable"
// Trong database/migrations/migrations.go:
// Up: tinoleaf.CreateSavedViewsTable

// Trên *tinoleaf.Panel[models.User]:
tinoleaf.NewPanel[models.User]("admin", "/admin").
	SavedViews(tinoleaf.NewSavedViews[models.User]().CanShare(policies.IsAdmin))
```

## Khai báo `TableTab` và `.SavedViews()` trên bảng {#khai-bao-tab}

Trong `Resource.Table`, gọi `.Tabs(...)` (hoặc nối nhiều `.Tab(..)`) cùng `.SavedViews()`. `tinoleaf.NewAllTableTab[M, U](label)` tạo tab không thu hẹp điều kiện (giữ toàn bộ phạm vi `Resource.Query(ctx, user)`), còn `tinoleaf.NewTableTab[M, U](slug, label, fn)` thu hẹp thêm trên `*db.Query[M]`. Chỉ những tab gắn `.Badge()` mới chạy câu đếm ở `/_tab-counts/{resource}`:

{{go-snippet:order-shortcuts-tabs}}

Chọn tab mở mặc định bằng `.DefaultTab("slug")` (mặc định là tab đầu tiên) và gắn màu cảnh báo `schema.ColorDanger` cho tồn kho thấp như trên `Products`:

```go check="NewTable,NewAllTableTab,NewTableTab,Tabs,DefaultTab,SavedViews,Badge,BadgeColor,ColorDanger"
tinoleaf.NewTable().
	SavedViews().
	Tabs(
		tinoleaf.NewAllTableTab[models.Product, models.User]("Tất cả"),
		tinoleaf.NewTableTab[models.Product, models.User](
			"selling",
			"Đang bán",
			func(q *db.Query[models.Product], _ *models.User) *db.Query[models.Product] {
				return q.Where("products.is_visible = ?", true)
			},
		),
		tinoleaf.NewTableTab[models.Product, models.User](
			"low-stock",
			"Sắp hết hàng",
			func(q *db.Query[models.Product], _ *models.User) *db.Query[models.Product] {
				return q.Where("products.stock <= ?", 5)
			},
		).Badge().BadgeColor(schema.ColorDanger),
	).
	DefaultTab("all")
```

## Kiểm tra lúc khởi động {#panel-check}

- Gọi `(*Table).SavedViews()` trên một `Panel` chưa cấu hình `(*Panel).SavedViews(..)` sẽ dừng khởi động ngay trong `tinoleaf.New`.
- Mỗi bảng khai tối đa `12` tab; `slug` phải theo khuôn kebab-case (`^[a-z0-9]+(-[a-z0-9]+)*$`) và không trùng; nhãn dài `1..=60` ký tự sau khi cắt khoảng trắng; `DefaultTab` phải khớp một `slug` đã khai; `NewTableTab` bắt buộc có hàm `query` khác `nil`.
- `RelationManager` kế thừa bảng từ resource đích tự động bỏ `tabs`, `default_tab` và `saved_views`; khai báo trực tiếp trên bảng riêng của `RelationManager` hoặc `PageTable` (`CustomPage`) sẽ dừng khởi động.

## Bảo mật phạm vi dữ liệu và hợp đồng HTTP {#bao-mat}

- **Không bao giờ vượt phạm vi `Resource.Query(ctx, user)`:** lối tắt chỉ lưu trạng thái bộ lọc (`SavedViewState`: `tab`, `q`, `filters`, `rules`, `sort`, `dir`, `column_order`, `hidden_columns`), không bao giờ lưu khoá bản ghi hay kết quả truy vấn. Khi quản trị viên chia sẻ lối tắt nhóm và nhân viên phạm vi hẹp mở lối tắt đó, `/_rows`, `/_export` và `/_tab-counts` đều chạy trên `Query(ctx, viewer)` của chính người đang xem.
- **Cô lập lối tắt cá nhân (`404`) và kiểm quyền nhóm (`403` trước `422`):** truy cập lối tắt cá nhân của người khác luôn trả `404` ở mọi phương thức (kể cả quản trị viên). Gửi `is_shared: true` hoặc sửa/xoá lối tắt nhóm khi `CanShare` từ chối sẽ trả `403` trước khi kiểm `422`.
- **Kiểm chứng `state` và giới hạn tài nguyên:** thân JSON tối đa `16 KB`, tên `1..=60` ký tự, tối đa `50` lối tắt mỗi người mỗi resource (`50` lối tắt nhóm mỗi resource), giới hạn tần suất ghi (`429`), và mọi trường trong `state` đều qua cùng bộ kiểm như `_rows` và `_table-preferences`. Cột hoặc tab cũ đã gỡ ở bản mới được lọc sạch tự động khi đọc `GET /_views/{resource}`.

:::cards
- tables/advanced-filters | Câu điều kiện nâng cao | Ghép điều kiện `và`/`hoặc` rồi lưu thẳng thành lối tắt một chạm trên dải PageTabs.
- tables/customizing-tables | Tuỳ chỉnh bảng | Lưu kèm thứ tự cột và cột ẩn trong lối tắt mà không ghi đè tuỳ chỉnh cá nhân.
:::
