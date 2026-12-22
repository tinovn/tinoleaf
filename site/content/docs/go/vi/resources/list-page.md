---
title: Trang danh sách
navTitle: Trang danh sách
description: Cách Resource.Table chiếu cột chặt chẽ, nạp tiêu đề quan hệ belongs_to trong phạm vi quyền, sắp xếp ổn định và phân trang trong bản Go.
order: 32
---

Trang danh sách của resource nằm tại `{path}/{slug}` và nạp các dòng từ `GET {path}/_rows/{slug}` sau khi người dùng vượt qua `CanViewAny`.

## Chiếu dòng chặt chẽ {#chieu-dong}

Tinoleaf không bao giờ tuần tự hoá nguyên struct model Go trả về trình duyệt. Mỗi phần tử trong `Rows.data` chỉ gồm:

- `_key`: khoá chính của bản ghi chuyển thành chuỗi (`"12"`, UUID hoặc ULID).
- `_can`: `{ "view": bool, "update": bool, "delete": bool }` tính riêng trên từng dòng qua `CanView(record)`, `CanUpdate(record)` và `CanDelete(record)`.
- Các cột đã khai báo trong `Resource.Table` (kèm trường phụ gắn qua `TextColumn.Description` nếu có).

{{go-snippet:product-table}}

## Tải tiêu đề quan hệ `belongs_to` theo phạm vi quyền {#tieu-de-quan-he}

Khi cột gọi `.Relationship(func(c *models.Category) *string { return &c.Name })`, Tinoleaf điền khoá phẳng `"category.name"` bằng cách tra qua resource đích (`Categories`):

1. Nếu người dùng không qua được `Categories.CanViewAny`, ô quan hệ nhận giá trị `null`.
2. Nếu được phép, Tinoleaf gom lô đọc qua `Categories.Query(ctx, user)`, giữ nguyên mọi giới hạn phạm vi dòng trên `models.Category`.

## Sắp xếp, phân trang và trạng thái rỗng {#sap-xep-va-phan-trang}

- **Thứ tự mặc định và khoá phụ chống trượt trang:** `.DefaultSort(&p.Name, tinoleaf.Asc)` đặt thứ tự ban đầu (mặc định sắp theo khoá chính giảm dần). Khi sắp theo cột khác khoá chính, Tinoleaf tự nối thêm khoá chính có gắn tên bảng làm thứ tự phụ để phân trang không lặp hay sót bản ghi.
- **Kích thước trang:** `.PerPage(25)` chọn số dòng mặc định trong `{10, 25, 50, 100}` (kiểm tra lúc khởi động; tham số `per_page` ngoài tập hợp sẽ quay về mặc định của bảng).
- **Trạng thái rỗng:** `.EmptyState("Chưa có sản phẩm", "Thêm sản phẩm đầu tiên vào cửa hàng.")` đặt tiêu đề và mô tả khi bảng không có dòng nào.

```go check="NewTable,DefaultSort,Desc,PerPage,EmptyState"
tinoleaf.NewTable().
	DefaultSort(&p.ID, tinoleaf.Desc).
	PerPage(50).
	EmptyState("Chưa có sản phẩm", "Thêm sản phẩm đầu tiên vào cửa hàng.")
```

:::cards
- tables/columns | Các loại cột | Xem sáu builder cột Go và cách ẩn cột trên màn hình hẹp.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Cấu hình tìm tiếng Việt `sqlitefold`, chip lọc và bộ lọc ba trạng thái.
- tables/shortcuts-and-tabs | Dải lối tắt và góc nhìn đã lưu | Khai báo tab định sẵn có huy hiệu đếm bất đồng bộ và lưu lối tắt cá nhân hoặc chia sẻ nhóm.
:::
