---
title: Nhãn, đường dẫn và số đếm menu
navTitle: Nhãn và số đếm menu
description: Tuỳ chỉnh $slug, khoá bản ghi chuẩn tắc, nhãn số ít/số nhiều, biểu tượng 2 lớp, nhóm menu, navigationBadge() và $hiddenInNavigation trong PHP.
order: 36
---

Mỗi lớp con `Tinoleaf\Resource` định nghĩa đoạn URL, vị trí trong thanh bên, biểu tượng hai lớp, nhãn số ít/số nhiều và hàm đếm số trực tiếp cạnh mục menu.

## Quy tắc `$slug` và URL khoá chuẩn tắc {#slug-va-url}

- **`$slug`:** `protected static ?string $slug = 'products';` đặt đoạn URL (`{path}/{slug}`). Khi để `null`, Tinoleaf tự tạo slug kebab-case số nhiều từ tên lớp `$model`. `Panel::check()` yêu cầu slug dài `1..64` ký tự (`a-z`, `0-9`, `-`, không mở đầu bằng `-`) và duy nhất trong panel.
- **Khoá chính chuẩn tắc trên URL:** khoá bản ghi luôn là chuỗi trong JSON (`"12"`, UUID, ULID). Với khoá số nguyên, Tinoleaf kiểm tra dạng chuỗi chuẩn tắc (không chấp nhận `012`, `12.0` hay `+12` — trả `404`). Khoá chuỗi không chứa `/` được giữ nguyên.

## Nhãn, biểu tượng và nhóm menu {#nhan-va-nhom-menu}

- **`$label` và `$pluralLabel`:** `$label = 'đơn hàng'` (danh từ số ít) và `$pluralLabel = 'Đơn hàng'` (hiển thị trên thanh bên và đầu trang danh sách).
- **`$icon`:** `protected static Icon $icon = Icon::Clipboard;` chọn một trong 48 biểu tượng hai lớp thuộc enum `Tinoleaf\Schema\Icon`.
- **Nhóm tiêu đề và cluster trên `Panel`:** gọi `->navigationGroup('Bán hàng')` trước `->resource(OrderResource::class)` để gom mục dưới một tiêu đề thanh bên, hoặc dùng `->cluster($slug, $label, $icon)` + `->clusterSection($label)` cho menu con. Resource mà `Policy::viewAny($user)` từ chối tự động ẩn khỏi `navigation` và `Page.cluster`.

## Số đếm cạnh mục menu với `navigationBadge()` {#so-dem-menu}

Ghi đè `navigationBadge(Authenticatable $user): ?int` trên `Resource` để hiện số đếm trực tiếp cạnh mục menu (ví dụ đếm đơn chờ xử lý trong `OrderResource`):

```php file="app/Tinoleaf/Admin/Resources/OrderResource.php" check="Resource,Authenticatable"
public static function navigationBadge(Authenticatable $user): ?int
{
    $pending = self::query($user)->where('status', 'new')->count();

    return $pending > 0 ? $pending : null;
}
```

- `navigationBadge()` chỉ chạy cho các resource người dùng vượt qua `Policy::viewAny($user)`.
- Trả về `null` sẽ ẩn viên số; trả về số nguyên hiển thị viên số đếm (`tabular-nums`).
- Nếu có ngoại lệ khi đếm, Tinoleaf báo qua trình báo lỗi của Laravel (`report()`) và bỏ qua viên số để không làm hỏng trang.

## Ẩn resource khỏi menu với `$hiddenInNavigation` {#hidden-in-navigation}

Đặt `protected static bool $hiddenInNavigation = true;` cho các resource phụ (ví dụ nhãn, danh mục tra cứu) vẫn cần URL trực tiếp, tìm kiếm toàn panel hoặc làm đích cho quan hệ mà không làm chật thanh bên:

```php file="app/Tinoleaf/Admin/Resources/TagResource.php" check="Resource,Icon"
final class TagResource extends Resource
{
    protected static string $model = Tag::class;
    protected static ?string $slug = 'tags';
    protected static Icon $icon = Icon::Tag;
    protected static string $label = 'nhãn';
    protected static string $pluralLabel = 'Nhãn';
    protected static bool $hiddenInNavigation = true;
}
```

- Resource ẩn không xuất hiện trong `navigation` hay danh sách mục con của `Page.cluster` và không gọi `navigationBadge()`.
- Mọi đường dẫn (`{path}/{slug}`, `_schema`, `_rows`, `_records`), kiểm quyền, tìm toàn panel và tra cứu quan hệ (`Select`, `MultiSelect`, `BelongsToManyRelation`) vẫn hoạt động bình thường.

:::cards
- panels | Panel | Sắp xếp nhóm điều hướng, cluster, thương hiệu và widget trên `PanelProvider`.
- reference/icons-and-colors | Biểu tượng, màu và khung | Tra cứu đủ 48 giá trị của `Tinoleaf\Schema\Icon`.
:::
