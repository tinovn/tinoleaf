---
title: Các loại cột
navTitle: Các loại cột
groupTitle: Hướng dẫn
description: Tra cứu bảy lớp tạo cột trong PHP, dòng mô tả phụ, nhãn trạng thái nhiều màu, ảnh thu nhỏ và ẩn cột theo Breakpoint.
order: 51
---

Mọi lớp cột trong `Tinoleaf\Tables\Columns` đều khởi tạo bằng `::make($column)` và có chung ba phương thức `->label(..)`, `->sortable()` cùng `->hideBelow(Breakpoint::Md | Breakpoint::Lg | Breakpoint::Xl)` (riêng `ImageColumn` không hỗ trợ sắp xếp).

## Bảy lớp tạo cột dữ liệu {#sau-builder-cot}

| Lớp cột | Kiểu dữ liệu cột | Tuỳ chọn riêng |
| --- | --- | --- |
| `TextColumn::make('name')` | Mọi kiểu chuỗi / khoá ngoại | `->searchable()`, `->description('email')`, `->mono()`, `->copyable()`, `->limit(40)`, `->relationship(Model::class, 'name')`, `->url(..)`, `->download()`, `->editable()` |
| `MoneyColumn::make('price')` | Số nguyên đơn vị nhỏ nhất | `->currency('VND')`, `->decimals(2)`, `->editable()` |
| `NumberColumn::make('stock')` | Số nguyên / số thực | `->decimals(2)`, `->suffix('cái')`, `->editable()` |
| `BadgeColumn::make('status')` | Chuỗi / enum trạng thái | `->option($value, $label, Color::...)`, `->options([...])`, `->editable()`, `->editableOptions([...])` |
| `ToggleColumn::make('is_visible')` | Boolean | Hiển thị trạng thái bật/tắt chỉ đọc |
| `DateColumn::make('placed_at')` | Ngày / ngày giờ | `->date()` hoặc `->datetime()` (tự suy `'date'` từ `$casts` kiểu `date`) |
| `ImageColumn::make('image_path')` | Chuỗi khoá tệp | `->circular()` (`rounded: "full"`), tải ảnh cùng nguồn từ `Row.media` |

## Dòng mô tả phụ và mã có nút sao chép {#dong-phu-va-ma}

`TextColumn::description` hiển thị thêm giá trị cột thứ hai ngay dưới chữ chính (như email dưới tên khách hàng trong `CustomerResource`), còn `->mono()` và `->copyable()` định dạng chữ đơn cách kèm nút sao chép cho mã đơn hoặc SKU:

{{php-snippet:customer-table}}

> [!NOTE]
> Ô tìm kiếm của bảng chỉ quét các cột gắn `->searchable()`. Cột chỉ gắn vào `->description(..)` không tự động nằm trong diện tìm kiếm — nếu cần tìm theo SKU, hãy khai báo SKU thành một cột `->searchable()` riêng (kèm `->hideBelow(Breakpoint::Md)` cho màn nhỏ).

## Cột nhãn trạng thái nhiều màu (`BadgeColumn`) {#cot-nhan-mau}

`BadgeColumn` ánh xạ giá trị chuỗi hoặc enum lưu trong cơ sở dữ liệu sang nhãn chữ rõ nghĩa và màu `Color` (`Color::Success`, `Color::Warning`, `Color::Danger`, `Color::Info`, `Color::Neutral`):

{{php-snippet:order-badge}}

## Ẩn cột phụ trên màn hình hẹp {#an-cot-man-nho}

Gọi `->hideBelow(Breakpoint::Md)` (ẩn dưới `768 px`) hoặc `->hideBelow(Breakpoint::Lg)` (ẩn dưới `1024 px`) trên các cột phụ để màn hình di động gọn gàng, không tràn ngang. Bảng vẫn dài hơn khung ở máy xách tay thì dùng `->hideBelow(Breakpoint::Xl)` để ẩn cột phụ dưới `1280 px`: cột vẫn có ở thẻ trên điện thoại (dưới `768 px`), trong tệp CSV và trong menu chọn cột, nơi người dùng tự bật lại được cho trình duyệt đang dùng. Các khổ này chỉ dành cho cột của bảng; lưới của biểu mẫu có `columns` và `span` riêng.

:::cards
- tables/inline-editing | Sửa trực tiếp trong ô | Bật `->editable()` trên `TextColumn`, `NumberColumn`, `MoneyColumn` và `BadgeColumn`.
- tables/customizing-tables | Tùy chỉnh bảng | Cho phép mỗi nhân viên ẩn/hiện cột, kéo thả đổi thứ tự cột và chọn mật độ dòng.
- tables/search-and-filters | Tìm kiếm và bộ lọc | Kết hợp cột `->searchable()` với `SelectFilter` và `TernaryFilter`.
- reference/icons-and-colors | Biểu tượng, màu và khung | Tra cứu các giá trị `Color` và `Breakpoint`.
:::
