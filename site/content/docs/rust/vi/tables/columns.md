---
title: Các loại cột
navTitle: Các loại cột
groupTitle: Hướng dẫn
description: Tra cứu bảy builder cột có kiểm kiểu trong Rust, dòng mô tả phụ, nhãn trạng thái nhiều màu, ảnh thu nhỏ và ẩn cột theo Breakpoint.
order: 51
---

Mọi builder cột đều nhận `laravel::model::Column<M, T>` và dùng chung ba phương thức `.label(..)`, `.sortable()` và `.hide_below(Breakpoint::Md | Breakpoint::Lg | Breakpoint::Xl)`.

## Bảy builder cột dữ liệu {#sau-builder-cot}

| Builder | Ràng buộc cột | Tuỳ chọn riêng |
| --- | --- | --- |
| `TextColumn` | Mọi cột `T` | `.searchable()`, `.description(Model::col)`, `.mono()`, `.copyable()`, `.relationship(Related::title)`, `.editable()` |
| `MoneyColumn` | `IntegerValue` | `.currency("VND")`, `.decimals(u8)`, `.editable()` |
| `NumberColumn` | `NumberValue` | `.decimals(u8)`, `.suffix("cái")`, `.editable()` |
| `BadgeColumn` | Mọi cột `T` | `.option(value, label, Color)`, `.editable()`, `.editable_options(..)` |
| `ToggleColumn` | `BoolValue` | Hiển thị trạng thái bật/tắt chỉ đọc |
| `DateColumn` | `TemporalValue` | Tự chọn `"date"` (`civil::Date`) hoặc `"datetime"` (`Timestamp`) |
| `ImageColumn` | `TextValue` (`String`, `Option<String>`) | `.circular()` (`rounded: "full"`), tải ảnh cùng nguồn từ `Row.media` |

## Dòng mô tả phụ và mã có nút sao chép {#dong-phu-va-ma}

`TextColumn::description` hiển thị thêm giá trị của một cột khác cùng bản ghi ở dòng thứ hai ngay dưới chữ chính (như email dưới tên khách hàng trong `CustomerResource`), còn `.mono()` và `.copyable()` dùng cho mã đơn hoặc SKU:

{{snippet:customer-table}}

> [!NOTE]
> Ô tìm kiếm của bảng chỉ tìm trên các cột đánh dấu `.searchable()`. Cột chỉ gắn vào `.description(..)` không tự động được tìm—nếu muốn tìm theo cả tên lẫn SKU, hãy khai báo SKU thành một cột `.searchable()` riêng (kết hợp `.hide_below(Breakpoint::Md)` trên màn nhỏ).

## Cột nhãn trạng thái nhiều màu (`BadgeColumn`) {#cot-nhan-mau}

`BadgeColumn` ánh xạ giá trị chuỗi hoặc enum lưu trong CSDL sang nhãn chữ rõ nghĩa và màu ngữ nghĩa `Color` (`Success`, `Warning`, `Danger`, `Info`, `Neutral`), đảm bảo trạng thái luôn có chữ đi kèm chứ không chỉ dựa vào màu sắc:

{{snippet:order-badge}}

## Ẩn cột phụ trên màn hình hẹp {#an-cot-man-nho}

Gọi `.hide_below(Breakpoint::Md)` (ẩn dưới `768 px`) hoặc `.hide_below(Breakpoint::Lg)` (ẩn dưới `1024 px`) trên các cột phụ để giao diện di động gọn gàng và không tràn ngang. Bảng vẫn dài hơn khung ở máy xách tay thì dùng `.hide_below(Breakpoint::Xl)` để ẩn cột phụ dưới `1280 px`: cột vẫn có ở thẻ trên điện thoại (dưới `768 px`), trong tệp CSV và trong menu chọn cột, nơi người dùng tự bật lại được cho trình duyệt đang dùng. Các khổ này chỉ dành cho cột của bảng; lưới của biểu mẫu có `columns` và `span` riêng.

:::cards
- tables/inline-editing | Sửa trực tiếp trong ô | Bật `.editable()` trên `TextColumn`, `NumberColumn`, `MoneyColumn` và `BadgeColumn`.
- tables/customizing-tables | Tùy chỉnh bảng | Cho phép mỗi nhân viên ẩn/hiện cột, kéo thả đổi thứ tự cột và chọn mật độ dòng.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Kết hợp cột `.searchable()` với `SelectFilter` và `TernaryFilter`.
- reference/icons-and-colors | Biểu tượng, màu và khung | Xem toàn bộ giá trị của `Color` và `Breakpoint`.
:::
