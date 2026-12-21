---
title: Trang tuỳ biến
navTitle: Trang tuỳ biến
description: Dựng các màn nghiệp vụ độc lập (kind = "custom") trên Panel Go bằng cách ghép dải widget, bảng dữ liệu gắn Resource và biểu mẫu kiểm kiểu, kèm kiểm quyền mặc định từ chối.
order: 83
---

Khi một màn quản trị không gắn cứng với vòng đời CRUD của một bản ghi đơn lẻ — chẳng hạn trang **Vận hành ca**, bảng đối soát nhanh hay trang cấu hình nghiệp vụ — bạn dựng `*tinoleaf.CustomPage[U]` qua `tinoleaf.NewCustomPage[U]` và đăng ký lên panel bằng `.CustomPage(..)`. Trang phát hợp đồng JSON `schema/v1` thuần (`page.kind = "custom"`), ghép từ ba loại khối chuẩn (`widgets`, `table`, `form`) trên lưới Tino Design System mà không chèn bất kỳ HTML hay script tuỳ ý nào từ máy chủ.

:::showcase custom-page

## Khai báo và đăng ký `CustomPage` {#khai-bao-custom-page}

Trong ứng dụng mẫu Shop Go, trang **Vận hành ca** (`/admin/shift-ops`) nằm dưới nhóm điều hướng `"Bán hàng"`, kết hợp dải KPI trong ca, bảng đơn chờ xác nhận, sổ bàn giao ca lưu cache và nút nhắc bếp ở đầu trang:

{{go-snippet:custom-page-shift-ops}}

Bạn có thể đặt `.CustomPage(..)` ở mức gốc panel, bên trong `.NavigationGroup(..)` hoặc bên trong `.Cluster(..)` / `.ClusterSection(..)`:

```go check="NewPanel,Access,NavigationGroup,CustomPage,Cluster,ClusterSection"
panel := tinoleaf.NewPanel[models.User]("admin").
	Access(policies.ViewPanel).
	NavigationGroup("Bán hàng").
	Resource(orders).
	CustomPage(ShiftOpsPage(orders, products)).
	Cluster("cai-dat", "Cài đặt", schema.IconGear).
	ClusterSection("Vận hành").
	CustomPage(StorePreferencesPage())
```

## Ba loại khối nội dung (`blocks`) {#ba-loai-khoi}

Các khối xuất hiện theo đúng thứ tự nối chuỗi trên `*tinoleaf.CustomPage[U]`:

| Phương thức trên `CustomPage[U]` | Khối schema (`CustomPageBlock`) | Endpoint dữ liệu | Công dụng & phạm vi quyền |
| --- | --- | --- | --- |
| `.Widgets(id, w...)` / `.WidgetsTitled(id, title, w...)` | `type: "widgets"` | `GET {path}/_widgets/{widget}` | Dựng lưới `*StatsWidget[U]`, `*ChartWidget[U]` và `*TableWidget[M, U]`. Widget không qua `CanView` tự bị lọc khỏi schema (nhóm rỗng bị ẩn). |
| `.Table(NewPageTable[M, U](id, title, res) ..)` | `type: "table"` | `GET {path}/_pages/{page}/_tables/{block}` | Bảng chỉ đọc bắt buộc gắn với một `*Resource[M, U]` đã đăng ký trong cùng panel. Luôn đi qua `res.CanViewAny` và `res.Query(ctx, user)` trước khi áp `.Narrow(fn)`. Nhiều bảng trên cùng một trang phân trang, tìm kiếm và lọc độc lập mà không ghi đè URL trang. |
| `.Form(NewPageForm[In, U](id, title) ..)` | `type: "form"` | `GET \| PUT {path}/_pages/{page}/_forms/{block}` | Biểu mẫu độc lập nạp dữ liệu qua `.Fill(fn)` (nhận `PageFormContext[U]`) và kiểm kiểu struct `In` + lưu qua `.Save(fn)` (kèm `_options/{field}` cho ô chọn quan hệ). Khi `CanSave` từ chối hoặc không khai báo `.Save(..)`, mọi ô tự chuyển sang chỉ đọc và ẩn nút Lưu. |

## Thao tác đầu trang và huy hiệu menu {#thao-tac-dau-trang-va-huy-hieu}

- **Huy hiệu số đếm (`.NavigationBadge(fn)`):** nhận `(ctx context.Context, user *U)` và trả `(int64, error)`. Khi trả số `> 0`, huy hiệu hiện cạnh mục menu trên thanh bên (và cộng vào tổng huy hiệu của `Cluster` nếu trang nằm trong nhóm menu).
- **Ẩn khỏi menu (`.HiddenInNavigation()`):** giấu trang khỏi thanh bên và menu con của `Cluster`, nhưng vẫn giữ đường dẫn `{path}/{slug}` cùng cổng kiểm quyền `CanAccess`.
- **Nút hành động đầu trang (`.HeaderAction(NewHeaderAction / NewHeaderActionWithInput)`):** hiển thị trên `PageHeader`, hỗ trợ hộp xác nhận, lý do bắt buộc, biểu mẫu hộp thoại hoặc hành động liên kết (`.URL(..)`). Khi chạy, bộ hiển thị gọi `POST {path}/_pages/{page}/_actions/{action}`, bật `toast` và làm mới bảng/widget trên trang mà không xoá dữ liệu đang nhập dở trên `PageForm`.

## Mặc định từ chối và kiểm tra lúc khởi động {#bao-mat-va-kiem-tra-khoi-dong}

Mọi endpoint của trang tuỳ biến tuân thủ nguyên tắc **mặc định từ chối** và **`403` thắng `422`** (kiểm quyền trước khi đọc hoặc kiểm struct `In`, kể cả khi gửi thân rỗng `{}`):

- **Bắt buộc `.CanAccess(ability)`:** bỏ trống `CanAccess` trên `CustomPage` làm `tinoleaf.New` trả lỗi ngay trong `laravel.New`.
- **Bắt buộc `.CanSave(ability)` khi có `.Save(..)`:** mọi `PageForm` có `Save` mà thiếu `CanSave` đều dừng khởi động; mọi `HeaderAction` bắt buộc có `CanRun` và struct input không được định nghĩa phương thức `Authorize`.
- **Không rò rỉ dòng ngoài phạm vi Resource:** `NewPageTable` bắt buộc trỏ tới `*Resource[M, U]` đã đăng ký trong cùng panel, tự ẩn khỏi `_schema` khi `CanViewAny` từ chối và trả `403` trên `_tables/{block}` nếu gọi thẳng; truy vấn luôn đi từ `Resource.Query(ctx, user)` (chỉ bản ghi sống) rồi mới áp `.Narrow(..)`.
- **Chặn trường nhạy cảm và ghi đè trường khoá:** lúc khởi động, Tinoleaf từ chối mọi cột hoặc trường nhạy cảm (`password`, `remember_token`, `two_factor_secret`, `recovery_codes`, …) trên `PageTable` và `PageForm`, đồng thời cấm `NewFileUpload` và `NewMultiSelectRelation` trên `PageForm`. Lúc chạy thật, `GET _forms/{block}` chỉ chiếu các trường đã khai báo trên form và `PUT _forms/{block}` chặn ghi đè các trường đang bị ẩn/khoá bởi `VisibleWhen` / `DisabledWhen` so với dữ liệu `Fill` hiện tại.
- **Chống trùng slug:** slug của `CustomPage` phải đúng chuẩn `Slug` và không trùng bất kỳ `Resource`, `Cluster` hay tên dành riêng (`dashboard`, `profile`, `login`, `logout`, tiền tố `_`).

:::cards
- panels | Tổng quan Panel | Xem lại toàn bộ phương thức cấu hình `NewPanel[U]`, nhóm điều hướng và `Cluster`.
- panels/boot-checks | Kiểm tra lúc khởi động | Danh sách đầy đủ các quy tắc `tinoleaf.New` kiểm tra trong `laravel.New`.
- widgets | Widget bảng điều khiển | Dựng `NewStatsWidget`, `NewChartWidget` và `NewTableWidget` dùng lại trên `CustomPage`.
- actions/custom-actions | Thao tác tự định nghĩa | Khai báo `NewHeaderAction` có hộp xác nhận, biểu mẫu nhập liệu và `ActionOutcome`.
:::
