---
title: Thư viện component
navTitle: Thư viện component
sectionTitle: Thư viện component
description: Trực quan hoá toàn bộ 28 component có kiểm kiểu của Tinoleaf Go (trường biểu mẫu, khu bố cục, cột bảng, bộ lọc, mục xem chi tiết, thao tác và widget) vẽ trực tiếp bằng hệ giao diện thật.
order: 35
---

Mỗi thẻ dưới đây vẽ trực tiếp hình thái thật của một component trong `schema/v1/tinoleaf.schema.json` và gói hiển thị React nhúng sẵn (`go/dist`) mà không dùng ảnh chụp tĩnh. Bấm vào bất kỳ thẻ nào để mở trang tài liệu riêng của component đó kèm khung **Xem trước** tương tác (gõ thử, lọc thử, đổi sáng/tối độc lập) và danh mục đầy đủ từng phương thức builder Go.

## Danh mục 28 component {#danh-muc}

:::gallery all

:::cards
- forms | Form | Xem cách kết hợp các trường nhập và `NewSection` với `CreateWith` / `UpdateWith`.
- tables | Bảng | Xem cách kết hợp các cột, `go/sqlitefold`, bộ lọc và phân trang.
- infolists | Infolist | Xem cách tổ chức `NewInfolistSection`, cột phụ `.Aside()` và sáu mục hiển thị chỉ đọc.
- actions | Action | Xem cách kiểm quyền `auth.Ability` từng dòng và giao dịch xoá hàng loạt.
- widgets | Bảng điều khiển và widget | Xem cách gắn `NewStatsWidget`, `NewChartWidget` và `NewTableWidget` lên trang tổng quan.
:::
