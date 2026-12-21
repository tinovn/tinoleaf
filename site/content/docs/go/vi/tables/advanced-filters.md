---
title: Câu điều kiện nâng cao
navTitle: Câu điều kiện nâng cao
groupTitle: Bộ lọc
description: Ghép tối đa 10 điều kiện và/hoặc dạng câu tiếng Việt tự nhiên ngay trong nút Bộ lọc trên bảng Go, gom ngoặc WhereGroup an toàn sau Query(ctx, user).
order: 50.9
---

`(*Table).AdvancedFilters()` mở khung dựng câu điều kiện nâng cao (`?rules=<JSON FilterQuery>`) ngay bên trong nút **"Bộ lọc"** của thanh `FilterBar` mà không dựng thêm cột trái thu hẹp chiều ngang bảng. Nhân viên ghép tối đa 10 điều kiện `tất cả (và)` (`all`) hoặc `bất kỳ (hoặc)` (`any`) thành câu tiếng Việt tự nhiên, hiển thị chip súc tích dưới thanh lọc và giữ trọn trên URL.

:::showcase filter-advanced

## Cách dùng {#cach-dung}

Gọi `.AdvancedFilters()` để tự suy các trường lọc được từ những cột và bộ lọc không nhạy cảm trên bảng, kết hợp `.AdvancedFilterField(..)` cho các trường ngoài cột bảng (như `o.Note` trong Shop Go):

{{go-snippet:order-advanced-filters}}

Khi chỉ muốn mở một danh sách trường cố định (không tự suy từ cột bảng), dùng `.AdvancedFilterFields(...)`:

```go check="NewTable,AdvancedFilterFields,NewMoneyFilterField,NewBelongsToFilterField,NewSelectFilterField,Option,NewTextFilterField,NewBooleanFilterField,Label"
tinoleaf.NewTable().AdvancedFilterFields(
	tinoleaf.NewMoneyFilterField(&o.Total).Label("Tổng"),
	tinoleaf.NewBelongsToFilterField(&o.CustomerID, func(c *models.Customer) *string { return &c.Name }).Label("Khách hàng"),
	tinoleaf.NewSelectFilterField(&o.Status).Label("Trạng thái").Option("new", "Chờ xử lý").Option("paid", "Đã thanh toán"),
	tinoleaf.NewTextFilterField(&o.Note).Label("Ghi chú"),
	tinoleaf.NewBooleanFilterField(&p.IsVisible).Label("Hiện"),
)
```

## Ma trận kiểu trường và toán tử {#ma-tran-toan-tu}

Máy chủ chỉ chấp nhận các trường khai trong `Table.advanced_filters` và các toán tử hợp lệ theo `FilterFieldKind` (`422` tại `errors.rules` nếu sai kiểu):

| Kiểu (`kind`) | Hàm tạo `*tinoleaf.FilterField` | Toán tử cho phép (`op`) |
| --- | --- | --- |
| `text` | `NewTextFilterField`, `NewBelongsToFilterField` | `eq`, `neq`, `contains` (tìm tiếng Việt không dấu), `is_empty`, `is_not_empty` |
| `number` | `NewNumberFilterField` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty` |
| `money` | `NewMoneyFilterField` (`.Currency("VND")`) | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty` |
| `date` | `NewDateFilterField` | `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `between`, `is_empty`, `is_not_empty` |
| `select` | `NewSelectFilterField` (`.Option(..)`) | `eq` (thuộc `options`), `neq`, `is_empty`, `is_not_empty` |
| `boolean` | `NewBooleanFilterField` | `eq` (`true` / `false`) |

## Bảo mật và gom ngoặc `WhereGroup` {#bao-mat}

- **Không bao giờ nới lỏng `Resource.Query(ctx, user)`:** toàn bộ nhóm `rules` luôn được bọc trong một lời gọi `q.WhereGroup(...)` duy nhất đặt sau `Query(ctx, user)` và bộ lọc thùng rác `deleted_at`. Nhóm `match: "any"` (`OR`) không bao giờ thoát khỏi phạm vi dữ liệu của người dùng.
- **Chặn cột nhạy cảm và kiểm quyền `belongs_to`:** `tinoleaf.New` dừng khởi động nếu khai báo cột nhạy cảm (`password`, `remember_token`, `two_factor_*`, ...) hoặc trùng tên; trường `belongs_to` tự ẩn khỏi `_schema` và từ chối `422` khi thiếu `TargetResource.CanViewAny`.
- **Giới hạn tài nguyên:** tham số `rules` tối đa `2048` byte, `1..=10` điều kiện, chuỗi chữ tối đa `255` ký tự (`contains` tối đa `100` ký tự); áp dụng đồng nhất trên `GET _rows/{resource}` và `GET _export/{resource}`.

:::cards
- tables/date-range-filter | DateRangeFilter | Lọc khoảng ngày từ–đến có mốc chọn nhanh và quy đổi múi giờ panel.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Tổng quan tìm tiếng Việt không dấu, lọc nhanh và kiểm lỗi 422 của bảng.
:::
