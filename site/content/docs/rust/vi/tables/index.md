---
title: Bảng
navTitle: Tổng quan
sectionTitle: Bảng
description: Khai báo bảng danh sách bằng cột Rust có kiểm kiểu, tìm kiếm tiếng Việt không dấu, bộ lọc dạng chip và ba trạng thái, sắp xếp, phân trang và thao tác dòng.
order: 50
---

`Resource::table` dựng một `Table<Self::Model>` mô tả các cột, bộ lọc, thứ tự sắp xếp mặc định, số dòng mỗi trang, thông báo khi rỗng và thao tác trên từng dòng hoặc hàng loạt. Bước khai báo bảng không truy vấn CSDL; `GET {path}/_rows/{resource}` mới thực thi truy vấn theo phạm vi người dùng ở từng request.

{{snippet:product-table}}

:::preview table

## Thư viện component Bảng {#thu-vien-component}

:::gallery tables

## Các phương thức trên `Table` {#phuong-thuc-table}

| Phương thức | Công dụng |
| --- | --- |
| `.column(..)` | Thêm cột `TextColumn`, `MoneyColumn`, `NumberColumn`, `BadgeColumn`, `ToggleColumn` hoặc `DateColumn` |
| `.filter(..)` | Thêm `SelectFilter` (hộp chọn hoặc `.chips()`) hoặc `TernaryFilter` trên thanh công cụ bảng |
| `.default_sort(col, dir)` | Cột và chiều sắp xếp ban đầu `SortDirection::Asc` / `Desc` (mặc định khoá chính giảm dần) |
| `.per_page(u32)` | Số dòng mặc định mỗi trang trong `{10, 25, 50, 100}` (mặc định `25`, kiểm bởi `Panel::check`) |
| `.empty_state(title, desc)` | Tiêu đề và câu mô tả tuỳ chọn khi bảng không có bản ghi nào khớp |
| `.action(..)` | Gắn `EditAction` (`can_update`) hoặc `DeleteAction` (`can_delete`) lên từng dòng được phép |
| `.bulk_action(..)` | Gắn `BulkDeleteAction` (`can_delete` từng dòng) cho các dòng đang chọn |

:::cards
- tables/columns | Các loại cột | Cấu hình sáu loại cột, dòng phụ `.description(..)`, nhãn màu và ẩn cột trên màn hẹp.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Tìm tiếng Việt không dấu, lọc theo quan hệ, chip lọc và sắp xếp.
- actions | Action | Cơ chế cờ `_can` từng dòng và xoá hàng loạt trong một transaction.
:::
