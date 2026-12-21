---
title: Thư viện component
navTitle: Thư viện component
sectionTitle: Thư viện component
description: Trực quan hoá toàn bộ component của Tinoleaf PHP (trường biểu mẫu, khu bố cục, cột bảng, bộ lọc, mục xem chi tiết, thao tác, quan hệ và widget) vẽ trực tiếp bằng hệ giao diện thật.
order: 35
---

Mỗi thẻ dưới đây vẽ trực tiếp hình thái thật của một component trong `schema/v1/tinoleaf.schema.json` và gói hiển thị React dựng sẵn (`php/dist/`) mà không dùng ảnh chụp tĩnh. Bấm vào bất kỳ thẻ nào để mở trang tài liệu riêng của component đó kèm khung **Xem trước** tương tác (gõ thử, lọc thử, đổi sáng/tối độc lập) và danh mục đầy đủ từng phương thức builder PHP.

## Danh mục component {#danh-muc}

:::gallery all

:::cards
- forms | Form | Xem cách kết hợp các trường nhập và `Section` với `Resource::rules()`.
- tables | Bảng | Xem cách kết hợp các cột, `Tinoleaf\Search`, bộ lọc và phân trang.
- infolists | Infolist | Xem cách tổ chức `InfolistSection`, cột phụ `aside()` và các mục hiển thị chỉ đọc.
- actions | Action | Xem cách kiểm quyền `canRun` từng dòng và giao dịch xoá hàng loạt.
- widgets | Bảng điều khiển và widget | Xem cách gắn `StatsWidget`, `ChartWidget` và `TableWidget` lên trang tổng quan.
:::
