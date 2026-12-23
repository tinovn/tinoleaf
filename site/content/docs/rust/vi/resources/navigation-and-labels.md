---
title: Nhãn, đường dẫn và số đếm menu
navTitle: Nhãn và số đếm menu
description: Tuỳ chỉnh SLUG, URL khoá bản ghi chuẩn tắc, nhãn số ít/số nhiều, biểu tượng 2 lớp, nhóm menu và số đếm trực tiếp navigation_badge.
order: 36
---

Mỗi resource quyết định đoạn đường dẫn URL, vị trí trong thanh menu bên trái, biểu tượng hai lớp, nhãn số ít/số nhiều và số đếm trực tiếp cạnh tên mục menu.

## Quy tắc `SLUG` và URL khoá chuẩn tắc {#slug-va-url}

- **`SLUG`:** `const SLUG: &'static str = "products";` đặt đoạn URL (`{path}/{slug}`). `Panel::check` bắt buộc slug dài 1–64 ký tự, không mở đầu bằng `-`, chỉ gồm chữ thường ASCII, chữ số và dấu gạch ngang `-`, đồng thời không trùng với resource khác trong panel.
- **Khoá chính chuẩn tắc trên URL:** Tinoleaf đọc `{key}` theo đúng kiểu khoá chính của model và yêu cầu chuỗi định dạng ngược lại khớp từng ký tự với URL. Với khoá số nguyên, `/admin/products/12/edit` hợp lệ còn `/admin/products/012/edit` hay `/admin/products/12.0/edit` trả `404`, đảm bảo mỗi bản ghi chỉ có đúng một URL duy nhất.

## Nhãn, biểu tượng và nhóm menu {#nhan-va-nhom-menu}

- **`label()` và `plural_label()`:** `label()` trả danh từ số ít (ví dụ `"đơn hàng"`, dùng trong hộp thoại xác nhận và tiêu đề dự phòng trang sửa), còn `plural_label()` trả tên hiển thị trên thanh bên và đầu trang danh sách (`"Đơn hàng"`).
- **`ICON`:** `const ICON: Icon = Icon::Clipboard;` chọn một trong 48 biểu tượng hai lớp của Tino Design System v2 (`tinoleaf::schema::Icon`).
- **Nhóm tiêu đề và nhóm menu trên `Panel`:** gọi `.navigation_group("Bán hàng")` trên `Panel` trước các dòng `.resource::<OrderResource>()` để gom nhóm dưới một tiêu đề trong thanh bên, hoặc dùng `.cluster(slug, label, icon)` kèm `.cluster_section("...")` để gộp nhiều resource vào một mục duy nhất có menu con (`Page.cluster`). Resource đăng ký trước mọi `navigation_group` hay `cluster` nằm ở đầu menu không tiêu đề nhóm, và những resource mà `can_view_any(user)` trả `false` tự động ẩn khỏi danh sách `navigation` và `cluster` trong `_schema`.

## Số đếm cạnh mục menu với `navigation_badge` {#so-dem-menu}

Cài đặt hàm tuỳ chọn `navigation_badge(user)` trên `Resource` để hiển thị số đếm trực tiếp cạnh tên mục menu—ví dụ số đơn chờ xử lý trong `OrderResource`:

{{snippet:order-navigation-badge}}

- `navigation_badge` được tính ở mỗi lần gọi `_schema` cho các resource mà người dùng có quyền `can_view_any`.
- Trả `Ok(None)` sẽ ẩn nhãn số; trả `Ok(Some(count))` sẽ hiện viên số đếm (`tabular-nums`).
- Nếu truy vấn trong `navigation_badge` gặp lỗi `Err(..)`, Tinoleaf ghi lỗi qua `laravel::report` và bỏ qua viên số chứ không làm hỏng trang quản trị của người dùng.

Đặt màu cho số đếm bằng `navigation_badge_color(user)` (chỉ bản Rust, từ `0.4`):

```rust check="Resource,navigation_badge_color,Color"
fn navigation_badge_color(_user: &User) -> Option<Color> {
    Some(Color::Warning)
}
```

- Hàm chỉ được gọi khi số đếm lớn hơn 0. `None`, giá trị mặc định, giữ màu thường dùng.
- Mục của `cluster` hoặc [hàng thẻ](/vi/docs/rust/0.x/panels#tabs) lấy màu mạnh nhất trong các trang đang có số: danger, rồi warning, info, success, neutral.

## Ẩn resource khỏi menu với `HIDDEN_IN_NAVIGATION` {#hidden-in-navigation}

Đặt `const HIDDEN_IN_NAVIGATION: bool = true;` trên `Resource` cho các resource phụ (ví dụ nhãn, từ điển danh mục nhỏ) chỉ cần mở qua đường dẫn trực tiếp, tìm kiếm toàn panel hoặc làm đích cho quan hệ mà không làm chật thanh menu:

{{snippet:tag-hidden-in-navigation}}

- Resource ẩn không xuất hiện trong `navigation` hay mục con của `Page.cluster` (nếu một nhóm hoặc phần chỉ còn resource ẩn thì bị lược bỏ; trang của resource ẩn thuộc `cluster` vẫn giữ `Page.cluster` khi nhóm còn mục nhìn thấy khác) và không gọi `navigation_badge`.
- Mọi đường dẫn (`{path}/{slug}`, `_schema?page={slug}`, `_rows`, `_records`), kiểm quyền (`200` khi được phép, `403` khi không có quyền), tìm toàn panel và tra cứu quan hệ (`Select`, `MultiSelect`, `RelationManager`) vẫn hoạt động bình thường.

:::cards
- panels | Panel | Sắp xếp các nhóm điều hướng, thương hiệu và widget trên `Panel`.
- reference/icons-and-colors | Biểu tượng, màu và khung | Tra cứu đủ 48 giá trị `Icon` cho resource và thẻ số liệu.
:::
