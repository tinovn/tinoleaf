---
title: Dải lối tắt và góc nhìn đã lưu
navTitle: Lối tắt & tab đếm
groupTitle: Hướng dẫn
description: Gộp các tab lọc định sẵn TableTab có huy hiệu số đếm bất đồng bộ và các lối tắt cá nhân hoặc chia sẻ nhóm SavedViews vào một dải PageTabs duy nhất trong Rust.
order: 52.5
---

Trên các bảng vận hành nhiều trạng thái như đơn hàng hay kho hàng, Tinoleaf gộp cả hai nhu cầu vào **một dải `"Lối tắt"` duy nhất** (`PageTabs`): bên trái là các tab lọc định sẵn `TableTab` của lập trình viên (có huy hiệu đếm tải bất đồng bộ từ `GET {path}/_tab-counts/{resource}` không bao giờ chặn bảng `_rows`), nối tiếp ngay trên cùng dải đó là các lối tắt đã lưu của nhóm và của từng cá nhân (`SavedViews`). Khi người dùng thêm điều kiện lọc làm trạng thái khác với tab đang đứng, nút mảnh **`+ Lưu lối tắt`** tự hiện ở cuối dải.

:::showcase table-shortcuts

## Bật `SavedViews` và migration trên Panel {#bat-saved-views}

Tạo một migration gọi `tinoleaf::saved_views::create_table(tx)` để khởi tạo bảng `tinoleaf_saved_views`, sau đó bật `.saved_views(..)` trên `Panel<U>`. Quyền `.can_share(..)` mặc định là **từ chối (`false`)**: nhân viên thường vẫn lưu và sửa được lối tắt cá nhân, còn tạo/sửa/xoá lối tắt chia sẻ cho cả nhóm chỉ mở khi closure trả `true`:

```rust check="Panel,SavedViews,saved_views,can_share,create_table"
// Trong migration:
tinoleaf::saved_views::create_table(tx).await?;

// Trên Panel<User>:
Panel::new("admin", "/admin")
    .saved_views(SavedViews::new().can_share(|user: &User| user.is_admin))
```

## Khai báo `TableTab` và `.saved_views()` trên bảng {#khai-bao-tab}

Trong `Resource::table`, dùng `.tabs([...])` (hoặc nối nhiều `.tab(..)`) kết hợp `.saved_views()`. `TableTab::all(label)` biểu thị tab không thu hẹp điều kiện (giữ nguyên toàn bộ phạm vi `Resource::query(user)`), còn `TableTab::make(slug, label).query(|q, user| ...)` thu hẹp thêm trên phạm vi đó. Chỉ những tab gọi `.badge()` mới được đếm tại `/_tab-counts/{resource}`:

{{snippet:order-shortcuts-tabs}}

Có thể chọn tab mở mặc định bằng `.default_tab("slug")` (mặc định là tab đầu tiên) và đặt sắc thái huy hiệu `Color::Danger` cho các cảnh báo tồn kho như trên `ProductResource`:

```rust check="Table,TableTab,Color,tabs,all,make,query,badge,badge_color,default_tab,saved_views,Danger"
Table::<Product>::new()
    .saved_views()
    .tabs([
        TableTab::all("Tất cả"),
        TableTab::make("selling", "Đang bán")
            .query(|q, _user: &User| q.where_eq(Product::is_visible, true)),
        TableTab::make("low-stock", "Sắp hết hàng")
            .query(|q, _user: &User| q.where_lte(Product::stock, 5))
            .badge()
            .badge_color(Color::Danger),
    ])
    .default_tab("all")
```

### Thứ tự riêng của một tab (`default_sort`) {#thu-tu-rieng}

`.default_sort(column, direction)` trên `TableTab` đặt thứ tự dòng khi tab đó đang mở, thay cho `Table::default_sort`. Mũi tên ở tiêu đề cột theo đúng tab đang mở. Khi người xem bấm một cột thì thứ tự của người xem thắng, và giữ nguyên khi họ đổi sang tab khác:

```rust check="TableTab,SortDirection,make,query,default_sort"
TableTab::make("low-stock", "Sắp hết hàng")
    .query(|q, _user: &User| q.where_lte(Product::stock, 5))
    .default_sort(Product::stock, SortDirection::Asc)
```

`_rows` và `_export` không có `sort` cũng dùng thứ tự này.

## Kiểm tra lúc khởi động (`Panel::check`) {#panel-check}

- Gọi `Table::saved_views()` trên một `Panel` chưa bật `Panel::saved_views(..)` sẽ dừng khởi động ngay với hướng dẫn rõ ràng.
- Mỗi bảng khai tối đa `12` tab; `slug` phải theo khuôn kebab-case (`^[a-z0-9]+(-[a-z0-9]+)*$`) và không trùng lặp; nhãn dài `1..=60` ký tự sau khi cắt khoảng trắng; `default_tab` phải khớp một `slug` đã khai.
- Tab không phải `TableTab::all(..)` bắt buộc phải gắn `.query(..)`.
- `default_sort` của tab không được trỏ vào cột `.mask_vn_id()`, và không dùng chung với `.reorderable(..)` (bảng đó luôn theo thứ tự kéo thả).
- `RelationManager` kế thừa bảng từ resource đích sẽ tự động lược bỏ `tabs`, `default_tab` và `saved_views`; khai báo trực tiếp trên bảng riêng của `RelationManager` hoặc `PageTable` (`CustomPage`) sẽ bị `Panel::check` từ chối.

## Bảo mật phạm vi dữ liệu và hợp đồng HTTP {#bao-mat}

- **Không bao giờ vượt phạm vi `Resource::query(user)`:** lối tắt chỉ lưu cấu hình bộ lọc (`SavedViewState`: `tab`, `q`, `filters`, `rules`, `sort`, `dir`, `column_order`, `hidden_columns`), không bao giờ lưu danh sách khoá bản ghi hay kết quả truy vấn. Khi quản trị viên tạo lối tắt nhóm và nhân viên phạm vi hẹp bấm mở, cả `/_rows`, `/_export` lẫn `/_tab-counts` đều chạy trên `Resource::query(viewer)` của chính người đang xem.
- **Cô lập lối tắt cá nhân (`404`) và kiểm quyền nhóm (`403` trước `422`):** đọc, sửa hoặc xoá lối tắt cá nhân của người khác luôn trả `404` (kể cả với tài khoản quản trị). Gửi `is_shared: true` hoặc sửa/xoá lối tắt nhóm khi `can_share` trả `false` bị chặn `403` trước bước kiểm dữ liệu `422`.
- **Kiểm chứng `state` và giới hạn tài nguyên:** thân JSON tối đa `16 KB`, tên `1..=60` ký tự, tối đa `50` lối tắt mỗi người mỗi resource (`50` lối tắt nhóm mỗi resource), giới hạn tần suất ghi (`429`), và mọi trường trong `state` đều đi qua cùng bộ kiểm danh sách trắng như `_rows` và `_table-preferences`. Khi cột hoặc tab cũ bị gỡ ở lần triển khai sau, `GET /_views/{resource}` tự lọc bỏ phần lỗi thời để giao diện không bao giờ gãy.

:::cards
- tables/advanced-filters | Câu điều kiện nâng cao | Ghép điều kiện `và`/`hoặc` rồi lưu thẳng thành lối tắt một chạm trên dải PageTabs.
- tables/customizing-tables | Tuỳ chỉnh bảng | Lưu kèm thứ tự cột và cột ẩn trong lối tắt mà không ghi đè tuỳ chỉnh cá nhân.
:::
