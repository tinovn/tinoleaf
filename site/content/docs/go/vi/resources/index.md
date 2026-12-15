---
title: Resource
navTitle: Tổng quan
sectionTitle: Resource
description: Một resource biến một model Go thành trang danh sách, form tạo mới và form chỉnh sửa, được canh giữ ở mọi lần đọc và ghi bởi phạm vi Query cùng năm policy bắt buộc.
order: 30
---

Một resource nối một model của Laravel Go với khu quản trị. Bạn khởi tạo struct `&tinoleaf.Resource[M, U]` một lần: Tinoleaf ánh xạ các con trỏ trường qua `db.Fields` lúc khởi động, phục vụ đầy đủ endpoint danh sách, tạo, sửa, xoá, xoá hàng loạt, tra cứu quan hệ và hiển thị theo Tino Design System v2.

## Một resource trong một khối {#mot-resource-trong-mot-khoi}

Dưới đây là trọn bộ resource `Products()` trong `go/examples/shop`, gồm bảng danh sách, form hai khối, truy vấn phạm vi dòng, năm policy `auth.Ability` cùng hai bộ xử lý ghi `CreateWith` và `UpdateWith`:

{{go-snippet:product-resource}}

## Con trỏ trường mẫu và generics của Go 1.27 {#model-va-cot-co-kieu}

Bên trong `Table: func(p *models.Product) *tinoleaf.Table` và `Form: func(p *models.Product) *tinoleaf.Form`, Tinoleaf truyền vào một con trỏ mẫu `*M`:

- Mọi builder cột và trường nhận con trỏ trường trên bản ghi mẫu đó (`tinoleaf.NewTextColumn(&p.Name)`, `tinoleaf.NewMoneyInput(&p.Price)`), đọc tên cột CSDL trực tiếp qua `db.Fields` mà không dùng `unsafe` hay chuỗi tên cột viết tay.
- Ràng buộc kiểu generic (`TextValue`, `NumberValue`, `IntegerValue`, `BoolValue`, `TemporalValue`) bắt lỗi sai kiểu ngay ở bước `go build`—truyền `&p.Name` vào `NewMoneyColumn` hay `&p.Price` vào `NewToggle` sẽ không biên dịch được.
- Phương thức generic `Relationship` (`NewTextColumn(&p.CategoryID).Relationship(func(c *models.Category) *string { return &c.Name })`) liên kết khoá ngoại tới resource của model đích và được `tinoleaf.New` kiểm chứng lúc khởi động.

## Trang nào sinh ra từ đâu {#trang-nao-sinh-ra-tu-dau}

Khi đăng ký `.Resource(resources.Products())` vào panel ở `/admin`, Tinoleaf tạo ba màn hình giao diện cùng nhóm endpoint JSON phía sau:

| Màn hình | Đường dẫn trình duyệt | Khai báo nguồn | Endpoint JSON phía sau |
| --- | --- | --- | --- |
| Trang danh sách | `/admin/products` | `Resource.Table` | `GET _schema?page=products`, `GET _rows/products`, `POST _action/products/bulk_delete` |
| Trang xem chi tiết | `/admin/orders/{key}` | `Resource.Infolist` + `ViewAction` | `GET _schema?page=orders/{key}`, `GET _infolist/orders/{key}` |
| Trang tạo mới | `/admin/products/create` | `Resource.Form` + `CreateWith` (`nil` thì tắt trang tạo) | `GET _schema?page=products/create`, `GET _options/products/{field}`, `POST _records/products` |
| Trang chỉnh sửa | `/admin/products/{key}/edit` | `Resource.Form` + `UpdateWith` / `Delete` (`Update` `nil` thì tắt trang sửa) | `GET _schema?page=products/{key}/edit`, `GET _records/products/{key}`, `PATCH` / `DELETE _records/products/{key}` |

> [!NOTE]
> Trang xem chi tiết chỉ đọc được bật khi resource khai báo `Resource.Infolist` và gọi `.ViewAction()` trên bảng. Khi để `Infolist` bằng `nil` hoặc rỗng, bấm vào dòng vẫn mở thẳng trang chỉnh sửa.

## Được canh giữ ở mọi lần đọc và ghi {#duoc-canh-giu-moi-lan-doc-ghi}

Mọi request tới panel đều tuân thủ ba chốt chặn trên máy chủ:

1. **Giới hạn phạm vi dòng (`Query(ctx, user)`):** bắt buộc khác `nil` trên mọi resource (`nil` sẽ dừng `laravel.New` lúc khởi động). Danh sách, đọc theo khoá, xoá hàng loạt, widget bảng, tiêu đề quan hệ và `_options` đều chỉ đọc qua `Query(ctx, user)`. Bản ghi ngoài phạm vi trả `404`.
2. **Năm policy `auth.Ability[U]` bắt buộc:** `CanViewAny`, `CanView`, `CanCreate`, `CanUpdate` và `CanDelete` đều bắt buộc khác `nil`. Policy sinh ra mặc định trả `auth.Allow(false)`, và kiểm quyền luôn chạy trước `Rules` kiểm dữ liệu (`403` trước `422`).
3. **Input có kiểu và quay lui giao dịch:** `CreateWith` và `UpdateWith` giải mã dữ liệu vào struct Go có kiểm tra bên trong transaction, đối chiếu khoá ngoại với `Query(ctx, user)` + `CanViewAny` của resource đích, và quay lui với `403` nếu sau khi ghi bản ghi rơi ra ngoài `Query(ctx, user)`.

## Danh sách hướng dẫn {#danh-sach-huong-dan}

:::cards
- resources/creating-resources | Tạo resource | Sinh mã bằng `make:tinoleaf-resource --generate`, lọc trường nhạy cảm và đăng ký vào `Panel`.
- resources/list-page | Trang danh sách | Chiếu cột, tải tiêu đề quan hệ, sắp xếp, phân trang và trạng thái rỗng.
- resources/create-and-edit-pages | Trang tạo và sửa | `CreateWith`, sửa một phần bằng `validation.Sometimes[T]` và tuỳ biến hàm `Delete`.
- resources/view-page | Trang xem chi tiết | Khai báo `Infolist`, `ViewAction`, endpoint `_infolist` và kiểm quyền `CanView`.
- resources/relation-managers | Quản lý bản ghi liên quan | Khai báo `NewHasMany` và `NewBelongsToMany` trong `Resource.Relations` bên dưới trang Sửa và Xem.
- resources/authorization | Phân quyền resource | Năm hàm `auth.Ability`, thứ tự kiểm quyền trước kiểm dữ liệu và cờ `_can` từng dòng.
- resources/scoping | Giới hạn phạm vi dòng | Áp `Query(ctx, user)` xuyên suốt truy vấn đọc, ô chọn quan hệ, xoá hàng loạt và transaction ghi.
- resources/navigation-and-labels | Nhãn, đường dẫn và số đếm menu | Quy tắc `Slug`, khoá số nguyên/chuỗi chuẩn tắc, 48 biểu tượng 2 lớp, nhóm menu và `NavigationBadge`.
- navigation/global-search | Tìm kiếm toàn panel (⌘K) | Khai báo `GlobalSearchColumns`, `GlobalSearchSubtitle` và ô tìm nhanh trên `Topbar`.
:::

## Tham chiếu struct `Resource[M, U]` {#tham-chieu-struct}

| Trường trên `Resource[M, U]` | Kiểu | Công dụng |
| --- | --- | --- |
| `Slug`, `Icon` | `string`, `schema.Icon` | Đoạn URL (`chữ thường`, số, `-`) và biểu tượng 2 lớp trên thanh bên |
| `Label`, `PluralLabel` | `string` | Nhãn số ít và số nhiều |
| `Table`, `Form` | `func(p *M) *Table` / `*Form` | Hàm khai báo bảng và form nhận con trỏ mẫu `*M` |
| `Infolist` | `func(p *M) *Infolist` | Hàm tuỳ chọn khai báo bố cục trang xem chi tiết chỉ đọc (`nil` nếu không mở trang xem) |
| `GlobalSearchColumns` | `func(p *M) []any` | Hàm tuỳ chọn trả các con trỏ cột chuỗi (`string`/`*string`) tham gia tìm kiếm toàn panel `⌘K` (`nil` nếu tắt) |
| `GlobalSearchSubtitle` | `func(record *M) string` | Hàm tuỳ chọn trả dòng phụ dưới tiêu đề bản ghi trong kết quả `⌘K` (`nil` hoặc `""` nếu bỏ) |
| `Query` | `func(context.Context, *U) *model.Builder[M]` | Phạm vi dòng bắt buộc cho mọi thao tác đọc và ghi |
| `CanViewAny`, `CanCreate` | `auth.Ability[U]` | Hai policy mức resource bắt buộc |
| `CanView`, `CanUpdate`, `CanDelete` | `func(*M) auth.Ability[U]` | Ba policy mức bản ghi bắt buộc |
| `Create`, `Update` | `Creator[M, U]`, `Updater[M, U]` | Dựng qua `tinoleaf.CreateWith` và `tinoleaf.UpdateWith` (`nil` thì bỏ trang tạo hoặc sửa) |
| `Delete` | `func(context.Context, *U, *M) error` | Hàm xoá tuỳ chọn (`nil` sẽ gọi `model.Delete(ctx, record)`) |
| `NavigationBadge` | `func(context.Context, *U) (int64, error)` | Hàm đếm số cạnh mục menu (`nil` nếu không hiện số) |
| `Relations` | `[]RelationOf[M, U]` | Danh sách `NewHasMany` và `NewBelongsToMany` hiển thị dưới trang Sửa và Xem |
