---
title: Các loại cột
navTitle: Các loại cột
groupTitle: Hướng dẫn
description: Tra cứu bảy hàm tạo cột có kiểm kiểu trong Go, dòng mô tả phụ, nhãn trạng thái nhiều màu, ảnh thu nhỏ và ẩn cột theo Breakpoint.
order: 51
---

Mọi hàm tạo cột đều nhận con trỏ trường từ bản ghi mẫu (`&p.Name`) và có chung ba phương thức `.Label(..)`, `.Sortable()` cùng `.HideBelow(schema.BreakpointMd | schema.BreakpointLg | schema.BreakpointXl)`.

## Bảy hàm tạo cột dữ liệu {#sau-builder-cot}

| Hàm khởi tạo | Ràng buộc generic | Tuỳ chọn riêng |
| --- | --- | --- |
| `NewTextColumn(&p.Name)` | Mọi `*T` | `.Searchable()`, `.Description(&p.Other)`, `.Mono()`, `.Copyable()`, `.Relationship(func(*R) *V)`, `.Editable()` |
| `NewMoneyColumn(&p.Price)` | `IntegerValue` | `.Currency("VND")`, `.Decimals(uint8)`, `.Editable()` |
| `NewNumberColumn(&p.Stock)` | `NumberValue` | `.Decimals(uint8)`, `.Suffix("cái")`, `.Editable()` |
| `NewBadgeColumn(&o.Status)` | Mọi `*T` | `.Option(value, label, schema.Color)`, `.Editable()`, `.EditableOptions(..)` |
| `NewToggleColumn(&p.IsVisible)` | `BoolValue` | Hiển thị trạng thái bật/tắt chỉ đọc |
| `NewDateColumn(&o.PlacedAt)` | `TemporalValue` | Tự chọn `"date"` (`date.Date`) hoặc `"datetime"` (`time.Time`) |
| `NewImageColumn(&p.ImagePath)` | `TextValue` (`string`, `*string`) | `.Circular()` (`rounded: "full"`), tải ảnh cùng nguồn từ `Row.Media` |

## Dòng mô tả phụ và mã có nút sao chép {#dong-phu-va-ma}

`TextColumn.Description` hiển thị thêm giá trị trường thứ hai ngay dưới chữ chính (như email dưới tên khách hàng trong `Customers()`), còn `.Mono()` và `.Copyable()` định dạng chữ đơn cách kèm nút sao chép cho mã đơn hoặc SKU:

{{go-snippet:customer-table}}

> [!NOTE]
> Ô tìm kiếm của bảng chỉ quét các cột gắn `.Searchable()`. Trường chỉ gắn vào `.Description(..)` không tự động nằm trong diện tìm kiếm—nếu cần tìm theo SKU, hãy khai báo SKU thành một cột `.Searchable()` riêng (kèm `.HideBelow(schema.BreakpointMd)` cho màn nhỏ).

## Cột nhãn trạng thái nhiều màu (`NewBadgeColumn`) {#cot-nhan-mau}

`NewBadgeColumn` ánh xạ giá trị chuỗi hoặc enum lưu trong CSDL sang nhãn chữ rõ nghĩa và màu `schema.Color` (`ColorSuccess`, `ColorWarning`, `ColorDanger`, `ColorInfo`, `ColorNeutral`):

{{go-snippet:order-badge}}

## Ẩn cột phụ trên màn hình hẹp {#an-cot-man-nho}

Gọi `.HideBelow(schema.BreakpointMd)` (ẩn dưới `768 px`) hoặc `.HideBelow(schema.BreakpointLg)` (ẩn dưới `1024 px`) trên các cột phụ để màn hình di động gọn gàng, không tràn ngang. Bảng vẫn dài hơn khung ở máy xách tay thì dùng `.HideBelow(schema.BreakpointXl)` để ẩn cột phụ dưới `1280 px`: cột vẫn có ở thẻ trên điện thoại (dưới `768 px`), trong tệp CSV và trong menu chọn cột, nơi người dùng tự bật lại được cho trình duyệt đang dùng. Các khổ này chỉ dành cho cột của bảng; lưới của biểu mẫu có `columns` và `span` riêng.

:::cards
- tables/inline-editing | Sửa trực tiếp trong ô | Bật `.Editable()` trên `TextColumn`, `NumberColumn`, `MoneyColumn` và `BadgeColumn`.
- tables/customizing-tables | Tùy chỉnh bảng | Cho phép mỗi nhân viên ẩn/hiện cột, kéo thả đổi thứ tự cột và chọn mật độ dòng.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Kết hợp cột `.Searchable()` với `NewSelectFilter` và `NewTernaryFilter`.
- reference/icons-and-colors | Biểu tượng, màu và khung | Tra cứu các hằng `schema.Color` và `schema.Breakpoint`.
:::
