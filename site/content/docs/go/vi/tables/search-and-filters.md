---
title: Tìm kiếm và bộ lọc
navTitle: Tìm kiếm và bộ lọc
groupTitle: Hướng dẫn
description: Cấu hình tìm kiếm tiếng Việt không dấu trên SQLite, bộ lọc NewSelectFilter dạng chip hoặc quan hệ, NewTernaryFilter và sắp xếp theo danh sách trắng trong Go.
order: 52
---

Tinoleaf kiểm tra chặt mọi tham số `q`, `filter[name]`, `sort`, `dir` và `per_page` theo danh sách trắng của bảng, luôn bind tham số SQL và trả `422` khi gặp cột chưa khai báo hoặc giá trị sai kiểu.

## Tìm kiếm tiếng Việt không dấu {#tim-kiem}

Gắn `.Searchable()` lên các `TextColumn` trực tiếp của model để mở ô tìm kiếm trên đầu bảng (`GET _rows/{slug}?q=...`):

- **Gộp dấu tiếng Việt trên SQLite:** khi import `_ "github.com/tinovn/tinoleaf/go/sqlitefold"`, SQLite chạy `tinoleaf_fold(col) LIKE ? ESCAPE '\'` đối chiếu với `fold.Contains(fold.Fold(q))` (nếu không import `sqlitefold`, Tinoleaf tự sinh biểu thức `replace()` lồng nhau cho kết quả giống hệt). Gõ `banh mi` hoặc `bk-0142` đều khớp `Bánh mì bơ tỏi` và `BK-0142`.
- **An toàn và giới hạn độ dài:** `fold.Contains` thoát đầy đủ `\`, `%` và `_` trên mọi hệ CSDL; từ khoá `q` tối đa 100 ký tự Unicode (vượt quá trả `422`).
- **Driver khác và cột quan hệ:** trên PostgreSQL hoặc MySQL ở bản `go/v0.1.0`, tìm kiếm dùng `LIKE` giữ nguyên dấu và ghi cảnh báo lúc khởi động. Cột quan hệ (`.Relationship(..)`) chưa hỗ trợ `Searchable` hoặc `Sortable` ở `go/v0.1.0`.

## Bộ lọc `NewSelectFilter` và `.Chips()` {#select-filter}

`tinoleaf.NewSelectFilter(&p.Field)` giữ lại các dòng có giá trị cột khớp lựa chọn:

- **Lựa chọn cố định dạng chip:** `.Option("vip", "Thân thiết")...Chips()` hiển thị dải chip bấm chọn nhanh trên đầu bảng:

{{go-snippet:customer-table}}

- **Lọc theo quan hệ:** `tinoleaf.NewSelectFilter(&p.CategoryID).Label("Danh mục").Relationship(func(c *models.Category) *string { return &c.Name })` tải tối đa 50 lựa chọn qua `_options/{resource}/{field}`, tuân thủ `Categories.Query(ctx, user)` và `CanViewAny`. Gọi thêm `.Searchable()` để mở ô tìm trong danh sách thả xuống.

## Bộ lọc ba trạng thái `NewTernaryFilter` {#ternary-filter}

`tinoleaf.NewTernaryFilter(&p.IsVisible)` tạo bộ lọc tất cả / đúng / sai cho mọi trường `BoolValue`, cho phép đặt nhãn riêng:

```go check="NewTernaryFilter,Label,TrueLabel,FalseLabel"
tinoleaf.NewTernaryFilter(&p.IsVisible).
	Label("Trên cửa hàng").
	TrueLabel("Đang hiện").
	FalseLabel("Đang ẩn")
```

:::cards
- tables/sqlitefold | Gói sqlitefold và fold | Kiến trúc chi tiết của hai gói con `go/sqlitefold` và `go/fold`.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Đối chiếu quy tắc kiểm tham số của `_rows` và `_options`.
:::
