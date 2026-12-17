---
title: Nhãn, đường dẫn và số đếm menu
navTitle: Nhãn và số đếm menu
description: Tuỳ chỉnh Slug, khoá bản ghi số nguyên và chuỗi chuẩn tắc, nhãn số ít/số nhiều, biểu tượng 2 lớp, nhóm menu và NavigationBadge trong Go.
order: 36
---

Mỗi `tinoleaf.Resource[M, U]` định nghĩa đoạn URL, vị trí trong menu bên trái, biểu tượng hai lớp, nhãn số ít/số nhiều và hàm đếm số trực tiếp cạnh mục menu.

## Quy tắc `Slug` và URL khoá chuẩn tắc {#slug-va-url}

- **`Slug`:** `Slug: "products"` đặt đoạn URL (`{path}/{slug}`). Kiểm tra lúc khởi động yêu cầu slug dài 1–64 ký tự, không mở đầu bằng `-`, chỉ dùng chữ thường ASCII, chữ số và `-`, đồng thời duy nhất trong panel.
- **Khoá chính chuẩn tắc trên URL:** khoá bản ghi luôn là chuỗi trong JSON (`"12"`, UUID, ULID). Với khoá số nguyên, Tinoleaf đọc `{key}` bằng `strconv.ParseInt` và bắt buộc `strconv.FormatInt` khớp từng ký tự với URL—nên `/admin/products/12/edit` hợp lệ còn `012`, `12.0` hay `+12` đều trả `404`. Khoá kiểu chuỗi (không chứa `/`) được giữ nguyên.

## Nhãn, biểu tượng và nhóm menu {#nhan-va-nhom-menu}

- **`Label` và `PluralLabel`:** `Label` là danh từ số ít (`"đơn hàng"`), còn `PluralLabel` hiển thị ở thanh bên và đầu trang danh sách (`"Đơn hàng"`).
- **`Icon`:** `Icon: schema.IconClipboard` chọn một trong 48 biểu tượng hai lớp trong gói `github.com/tinovn/tinoleaf/go/schema`.
- **Nhóm tiêu đề và nhóm menu trên `Panel`:** gọi `.NavigationGroup("Bán hàng")` trên `NewPanel` trước `.Resource(orders)` để gom các mục dưới một tiêu đề thanh bên, hoặc dùng `.Cluster(slug, label, icon)` + `.ClusterSection(label)` để gom nhiều resource phụ vào một mục thanh bên kèm menu con nhiều phần (xem mục Nhóm menu ở trang Panel). Những resource mà `CanViewAny` từ chối người dùng hiện tại sẽ tự ẩn khỏi `navigation` và `Page.cluster` trong `_schema`.

## Số đếm cạnh mục menu với `NavigationBadge` {#so-dem-menu}

Gán hàm `NavigationBadge: func(ctx context.Context, user *U) (int64, error)` trên `Resource` để hiện số đếm trực tiếp cạnh mục menu—ví dụ số đơn chờ xử lý trong `Orders()`:

{{go-snippet:order-navigation-badge}}

- `NavigationBadge` chạy mỗi lần tải `_schema` cho các resource người dùng có quyền `CanViewAny`.
- Để `NavigationBadge` bằng `nil` sẽ ẩn nhãn số; trả về số nguyên sẽ hiển thị viên số đếm (`tabular-nums`).
- Nếu hàm trả về `error`, Tinoleaf báo lỗi vào hệ thống ghi lỗi của framework và bỏ qua viên số để không làm hỏng phản hồi của trang.

## Ẩn resource khỏi menu với `HiddenInNavigation` {#hidden-in-navigation}

Đặt `HiddenInNavigation: true` trên `Resource` cho các resource phụ (ví dụ nhãn, danh mục tra cứu) vẫn cần đường dẫn trực tiếp, tìm kiếm toàn panel hoặc làm đích cho quan hệ mà không làm chật thanh bên:

{{go-snippet:tag-hidden-in-navigation}}

- Resource ẩn không xuất hiện trong `navigation` hay danh sách mục con của `Page.cluster` (nhóm tiêu đề và phần rỗng tự bị lược bỏ) và không gọi `NavigationBadge`; nếu nằm trong một `.Cluster(..)`, các trang của chính nó vẫn giữ `Page.cluster` khi nhóm còn mục nhìn thấy.
- Mọi đường dẫn (`{path}/{slug}`, `_schema?page={slug}`, `_rows`, `_records`), kiểm quyền (`200` khi được phép, `403` khi không có quyền), tìm toàn panel và tra cứu quan hệ (`NewSelect`, `NewMultiSelect`, `NewBelongsToMany`) vẫn hoạt động bình thường.

:::cards
- panels | Panel | Sắp xếp các nhóm điều hướng, thương hiệu và widget trên `NewPanel`.
- reference/icons-and-colors | Biểu tượng, màu và khung | Tra cứu đủ 48 hằng số `schema.Icon`.
:::
