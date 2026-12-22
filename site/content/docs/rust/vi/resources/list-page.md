---
title: Trang danh sách
navTitle: Trang danh sách
description: Cách Resource::table chiếu cột chặt chẽ, nạp tiêu đề quan hệ belongs_to trong phạm vi quyền, sắp xếp ổn định và phân trang.
order: 32
---

Trang danh sách của resource nằm tại `{path}/{slug}` và nạp các dòng từ `GET {path}/_rows/{slug}` sau khi người dùng vượt qua `can_view_any(user)`.

## Chiếu dòng chặt chẽ {#chieu-dong}

Tinoleaf không bao giờ tuần tự hoá nguyên struct model ORM trả thẳng về trình duyệt. Mỗi phần tử trong `Rows.data` chỉ chứa:

- `_key`: khoá chính của bản ghi chuyển thành chuỗi (`"12"`).
- `_can`: `{ "view": bool, "update": bool, "delete": bool }` tính riêng cho từng dòng từ `can_view`, `can_update` và `can_delete`.
- Các cột đã khai báo trong `Resource::table` (cùng cột phụ gắn qua `TextColumn::description` nếu có).

{{snippet:product-table}}

## Tải tiêu đề quan hệ `belongs_to` theo phạm vi quyền {#tieu-de-quan-he}

Khi cột dùng `.relationship(Category::name)`, Tinoleaf trả khoá phẳng có dấu chấm `"category.name"` trên từng dòng. Thay vì dùng `.with()` của ORM (vốn bỏ qua phạm vi quyền của model đích), Tinoleaf tra sang `CategoryResource`:

1. Nếu người dùng hiện tại không qua được `CategoryResource::can_view_any(user)`, ô đó để trống (`null`).
2. Nếu có quyền, Tinoleaf chạy một truy vấn gom lô qua `CategoryResource::query(user)` cho các khoá ngoại trên trang hiện tại, đảm bảo phạm vi dòng của `Category` luôn được giữ vững.

## Sắp xếp, phân trang và trạng thái rỗng {#sap-xep-va-phan-trang}

- **Thứ tự mặc định và khoá phụ chống trượt trang:** `.default_sort(Product::name, SortDirection::Asc)` đặt thứ tự ban đầu (nếu bỏ trống, bảng sắp theo khoá chính giảm dần). Khi sắp theo cột không phải khoá chính, Tinoleaf tự gắn thêm khoá chính làm thứ tự phụ để chuyển trang không bị lặp hay sót dòng. Mọi tên cột trong SQL đều gắn kèm tên bảng (`products.name`) nên `query(user)` có `join` cũng không bị trùng tên cột.
- **Kích thước trang:** `.per_page(25)` chọn số dòng mặc định trong tập `{10, 25, 50, 100}` (`Panel::check` từ chối số khác; tham số `per_page` lạ từ URL sẽ quay về mặc định của bảng).
- **Trạng thái rỗng:** `.empty_state("Chưa có sản phẩm", Some("Tạo sản phẩm đầu tiên để mở bán."))` tuỳ chỉnh tiêu đề và câu mô tả khi bảng chưa có dữ liệu.

```rust check="Table,per_page,empty_state,default_sort,SortDirection,Desc"
table
    .default_sort(Product::id, SortDirection::Desc)
    .per_page(50)
    .empty_state("Chưa có sản phẩm", Some("Thêm sản phẩm đầu tiên vào cửa hàng."))
```

:::cards
- tables/columns | Các loại cột | Xem chi tiết sáu builder cột có kiểu và ẩn cột trên màn hình hẹp.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Cấu hình tìm tiếng Việt không dấu, chip lọc và bộ lọc ba trạng thái.
- tables/shortcuts-and-tabs | Dải lối tắt và góc nhìn đã lưu | Khai báo tab định sẵn có huy hiệu đếm bất đồng bộ và lưu lối tắt cá nhân hoặc chia sẻ nhóm.
:::
