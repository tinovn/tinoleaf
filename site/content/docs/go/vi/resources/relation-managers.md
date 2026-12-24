---
title: Quản lý bản ghi liên quan
navTitle: Bản ghi liên quan
description: Khai báo NewHasMany và NewBelongsToMany trong Resource.Relations của Laravel Go, tách khỏi biểu mẫu cha và kiểm tra lúc khởi động.
order: 33.8
---

Quản lý bản ghi liên quan (`RelationOf[M, U]`) hiển thị danh sách bản ghi con ngay bên dưới trang **Chỉnh sửa** (`{path}/{slug}/{key}/edit`) và trang **Xem chi tiết** (`{path}/{slug}/{key}`), giúp quản trị viên xem, tìm kiếm, tạo mới, chỉnh sửa, xoá hoặc gắn/gỡ bản ghi liên kết mà không làm mất dữ liệu đang nhập ở trang cha.

:::showcase relation-manager

## Khai báo `NewHasMany` và `NewBelongsToMany` trên `Resource` {#khai-bao}

Gán danh sách manager vào trường `Relations` của struct `tinoleaf.Resource[M, U]`:

- **`tinoleaf.NewHasMany[M, C, U](name, childResource, fkSelector)`:** quản lý các bản ghi con có cột khoá ngoại trỏ tới bản ghi cha (ví dụ đơn hàng của khách hàng, sản phẩm thuộc danh mục). Hỗ trợ `.Table(..)` và `.Form(..)` cho hộp thoại tạo/sửa nhanh.
- **`tinoleaf.NewBelongsToMany[M, C, U](name, relationName, childResource, titleSelector)`:** quản lý bản ghi nối qua bảng trung gian (ví dụ nhãn gắn trên sản phẩm). Hỗ trợ hộp thoại **Thêm** (`_attach-options` + `_attach`) và **Gỡ** từng dòng hoặc hàng loạt (`_detach`) mà không xoá bản ghi gốc.

```go check="Resource,Relations,RelationOf,NewHasMany,Title,Icon,Table,Form,NewTable,NewForm,NewSection,NewTextColumn,NewMoneyColumn,NewBadgeColumn,NewDateColumn,NewTextInput,NewMoneyInput,ViewAction,EditAction,DeleteAction,DefaultSort,Desc,Columns,Section,Field,Required,Mono,Searchable,Sortable,Option,Label,IconClipboard,ColorWarning,ColorSuccess,ColorDanger"
Relations: []tinoleaf.RelationOf[models.Customer, models.User]{
	tinoleaf.NewHasMany[models.Customer, models.Order, models.User](
		"orders",
		ordersResource,
		func(o *models.Order) any { return &o.CustomerID },
	).
		Title("Đơn hàng của khách").
		Icon(schema.IconClipboard).
		Table(func(o *models.Order) *tinoleaf.Table {
			return tinoleaf.NewTable().
				Column(tinoleaf.NewTextColumn(&o.Code).Label("Mã đơn").Mono().Searchable().Sortable()).
				Column(tinoleaf.NewMoneyColumn(&o.Total).Label("Tổng").Sortable()).
				Column(
					tinoleaf.NewBadgeColumn(&o.Status).
						Label("Trạng thái").
						Option("new", "Chờ xử lý", schema.ColorWarning).
						Option("paid", "Đã thanh toán", schema.ColorSuccess).
						Option("cancel", "Đã huỷ", schema.ColorDanger),
				).
				Column(tinoleaf.NewDateColumn(&o.PlacedAt).Label("Đặt lúc").Sortable()).
				ViewAction().
				EditAction().
				DeleteAction().
				DefaultSort(&o.PlacedAt, tinoleaf.Desc)
		}).
		Form(func(o *models.Order) *tinoleaf.Form {
			// Không khai báo &o.CustomerID trong Form: máy chủ tự gắn vào bản ghi cha.
			return tinoleaf.NewForm().
				Columns(2).
				Section(
					tinoleaf.NewSection("Thông tin đơn hàng").
						Field(tinoleaf.NewTextInput(&o.Code).Label("Mã đơn").Required().Mono()).
						Field(tinoleaf.NewMoneyInput(&o.Total).Label("Tổng").Required()),
				)
		}),
},
```

Với quan hệ nhiều-nhiều (`belongs_to_many`), truyền tên quan hệ trên model cha, resource con và hàm chọn cột tiêu đề để hộp thoại gắn tìm kiếm:

```go check="Relations,RelationOf,NewBelongsToMany,Title,AllowOnView"
Relations: []tinoleaf.RelationOf[models.Product, models.User]{
	tinoleaf.NewBelongsToMany[models.Product, models.Tag, models.User](
		"tags",
		"tags",
		tagsResource,
		func(t *models.Tag) *string { return &t.Name },
	).
		Title("Nhãn sản phẩm").
		AllowOnView(),
},
```

| Phương thức | Mặc định | Công dụng |
| --- | --- | --- |
| `.Title(s)` | `child.PluralLabel` | Tiêu đề thẻ `Card` hoặc nhãn tab |
| `.Icon(icon)` | `child.Icon` | Biểu tượng hai lớp ở khối khi chưa có dòng nào |
| `.Table(fn)` | `child.Table` | Tuỳ biến cột, bộ lọc, thao tác dòng, `.Reorderable(..)` và `.BeforeReorder(..)` (cho `has_many`) |
| `.Form(fn)` | `nil` | Biểu mẫu hộp thoại tạo/sửa nhanh cho `has_many` (hỗ trợ đầy đủ `VisibleWhen`, `DisabledWhen` và `NewRepeater`) |
| `.AllowOnView()` | `false` (chỉ đọc) | Cho phép giữ các nút ghi (`create`, `attach`, `detach`, `reorder`) trên trang Xem chi tiết |
| `.HiddenOnEdit()` | `false` | Ẩn quan hệ khỏi trang Sửa (`edit`), chỉ hiển thị ở trang Xem (`view`); đòi resource cha có `Infolist` |
| `.EmptyAction(label, fn)` | `nil` | Gắn nút liên kết ở trạng thái trống với URL tính theo bản ghi cha (`func(*M) string`, trả `""` để ẩn nút); đòi bảng có `EmptyState` |

## Quan hệ chỉ ở trang xem (`HiddenOnEdit`) {#chi-o-trang-xem}

Khi trang sửa cần gọn gàng cho biểu mẫu chính còn danh sách bản ghi con chỉ nên hiện ở trang xem, gọi `.HiddenOnEdit()` trên `NewHasMany` hoặc `NewBelongsToMany`. Kết hợp thêm `.AllowOnView()` nếu vẫn muốn tạo, sửa, xoá hoặc gắn/gỡ bản ghi con ngay từ trang xem — như quan hệ **Đơn hàng của khách** trong Shop Go:

{{go-snippet:customer-orders-view-only}}

- Trang sửa (`edit`) bỏ quan hệ này khỏi `Page.relations` (và bỏ luôn khoá `relations` nếu không còn quan hệ nào).
- Trang xem (`view`) và toàn bộ endpoint `_relations/**` không đổi; quyền ghi trên trang xem vẫn theo `.AllowOnView()`.
- **Kiểm tra lúc khởi động:** gọi `.HiddenOnEdit()` trên resource cha không khai `Infolist` sẽ dừng khởi động kèm hướng dẫn sửa, vì quan hệ sẽ không xuất hiện ở trang nào.

## Sắp xếp dòng trong quan hệ `has_many` (`Reorderable` & `BeforeReorder`) {#sap-xep-quan-he}

Trong `NewHasMany`, gọi `.Reorderable(&child.Position)` và tuỳ chọn `.BeforeReorder(..)` ngay bên trong `.Table(..)`:

{{go-snippet:category-products-reorder}}

- Endpoint: `POST {path}/_relations/{resource}/{key}/{relation}/_reorder` với thân `{"keys": [...]}`.
- Quan hệ `belongs_to_many` không hỗ trợ sắp xếp (`POST .../_reorder` trả `404`, kể cả khi resource con tự bật `Reorderable`).
- Trên trang **Xem chi tiết** (`view`), tay nắm sắp xếp bị tắt trừ khi khai `.AllowOnView()`.
- Phạm vi kiểm tra là toàn bộ bản ghi con còn sống của bản ghi cha trong `Child.Query(ctx, user)` (tối đa `200` dòng), yêu cầu `Parent.CanUpdate` và `Child.CanUpdate` cho từng dòng.

## Kiểm tra lúc khởi động (`Panel.check`) {#kiem-tra-khoi-dong}

`tinoleaf.New` kiểm tra toàn bộ khai báo `Relations` ngay lúc ứng dụng khởi động:

1. **Tài nguyên con phải đăng ký trong cùng `Panel`:** nếu `childResource` chưa được gắn bằng `.Resource(..)`, ứng dụng dừng khởi động kèm hướng dẫn bổ sung để `Query(ctx, user)` và policy của con luôn canh giữ dữ liệu.
2. **Tên quan hệ là slug duy nhất trên tài nguyên cha:** chỉ gồm chữ thường, chữ số và `-`; trùng tên trên cùng tài nguyên cha bị từ chối lúc boot.
3. **Form `has_many` không được chứa cột khoá ngoại của cha:** đưa `&o.CustomerID` vào `.Form(..)` sẽ bị chặn ngay lúc khởi động vì máy chủ tự ràng buộc khoá ngoại theo bản ghi cha.
4. **Quan hệ `HiddenOnEdit()` đòi resource cha có `Infolist`:** nếu resource cha chưa có trang xem, ứng dụng dừng khởi động để tránh quan hệ bị ẩn hoàn toàn.
5. **Quan hệ `.EmptyAction(..)` đòi bảng có `EmptyState` và nhãn `1..60` ký tự:** tương tự `Table.EmptyAction`, bỏ sót `EmptyState` hoặc đặt nhãn rỗng/quá 60 ký tự sẽ dừng khởi động.

## Hợp đồng HTTP và phân quyền cha trước, con sau {#hop-dong-http}

Mọi endpoint dưới `{path}/_relations/{resource}/{key}/{relation}/...` đều kiểm **cha trước, con sau**: kiểm `Parent.CanViewAny`, nạp cha qua `Parent.Query(ctx, user)` (`404` nếu ngoài phạm vi), kiểm `Parent.CanView(parent)`, rồi kiểm `Child.CanViewAny` và giao tập dữ liệu với `Child.Query(ctx, user)`:

| Endpoint | Quyền bổ sung | Phản hồi |
| --- | --- | --- |
| `GET _relations/{res}/{key}/{rel}/_rows` | Cha `CanView` + con `CanViewAny` | `200 Rows` (tìm kiếm, sắp xếp, phân trang `10/25/50`) |
| `POST _relations/{res}/{key}/{rel}/_records` | Cha `CanUpdate` + con `CanCreate` (`has_many`) | `201 Saved` |
| `PATCH _relations/{res}/{key}/{rel}/_records/{child_key}` | Cha `CanUpdate` + con thuộc cha + con `CanUpdate` | `200 Saved` |
| `DELETE _relations/{res}/{key}/{rel}/_records/{child_key}` | Cha `CanUpdate` + con thuộc cha + con `CanDelete` | `204` |
| `POST _relations/{res}/{key}/{rel}/_reorder` | Cha `CanUpdate` + con `CanViewAny` + con `CanUpdate` từng dòng (`has_many`) | `204` |
| `GET _relations/{res}/{key}/{rel}/_attach-options?q=` | Cha `CanUpdate` + con `CanViewAny` (`belongs_to_many`) | `200 Options` (loại sẵn dòng đã gắn) |
| `POST _relations/{res}/{key}/{rel}/_attach` | Cha `CanUpdate` + con nằm trong `Child.Query(ctx, user)` | `200 ActionResult` |
| `POST _relations/{res}/{key}/{rel}/_detach` | Cha `CanUpdate` (`belongs_to_many`, 1–100 khoá) | `200 ActionResult` |

> [!NOTE]
> Trên trang **Xem chi tiết** (`view`), máy chủ ép chỉ đọc (`can.create = can.attach = can.detach = false`) trừ khi khai `.AllowOnView()`. Trên trang **Tạo mới** (`create`), khối bản ghi liên quan không bao giờ hiện vì bản ghi cha chưa có khoá chính.

## Cô lập giao diện với biểu mẫu cha {#co-lap-giao-dien}

- **Một quan hệ** vẽ trực tiếp thẻ `Card` có tiêu đề và nút góc phải (**Tạo `<con>`** cho `has_many`, **Thêm `<con>`** cho `belongs_to_many`). **Từ hai quan hệ trở lên** nhóm bằng `PageTabs` kèm viên đếm tổng số dòng khi tải xong.
- Khối quản lý bản ghi liên quan nằm **ngoài** thẻ `</form>` của trang cha; hộp thoại tạo/sửa/thêm dùng `Dialog` (`closeOnBackdrop={false}`) và chặn lan sự kiện `submit`, nên thao tác trên bản ghi con không làm mất chữ đang gõ dở trên form cha.

:::cards
- resources/create-and-edit-pages | Trang tạo và sửa | Quản lý biểu mẫu sửa cha và giữ dữ liệu nháp an toàn.
- resources/view-page | Trang xem chi tiết | Xem hồ sơ chỉ đọc kết hợp danh sách bản ghi liên quan bên dưới.
- resources/scoping | Giới hạn phạm vi dòng | Cách `Query(ctx, user)` của cha và con giao nhau ở mọi truy vấn.
:::
