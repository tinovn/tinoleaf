---
title: Tra cứu
navTitle: Tổng quan
sectionTitle: Tra cứu
description: Tài liệu tra cứu kỹ thuật đầy đủ cho các lệnh CLI, hợp đồng HTTP và JSON schema v1 cùng toàn bộ hằng số hiển thị của Tinoleaf bản Rust.
order: 120
---

Dùng mục tra cứu này để xem nhanh các cờ lệnh sinh mã, quy tắc lọc trường nhạy cảm, danh sách 12 endpoint và mã trạng thái của `schema/v1`, cùng toàn bộ 48 định danh `Icon` hai lớp xuất sẵn trong `tinoleaf::prelude::*`.

## Các kiểu xuất sẵn trong `prelude` {#prelude}

Dòng `use tinoleaf::prelude::*;` đưa toàn bộ builder và enum thường dùng vào phạm vi tệp resource:

```rust check="Panel,Resource,Table,Form,Section,TextColumn,MoneyColumn,NumberColumn,BadgeColumn,ToggleColumn,DateColumn,TextInput,Textarea,MoneyInput,NumberInput,Select,Toggle,DatePicker,DateTimePicker,SelectFilter,TernaryFilter,EditAction,DeleteAction,BulkDeleteAction,StatsWidget,TableWidget,Stat,StatValue,WidgetContext,Icon,Color,Locale,Breakpoint,SortDirection,WidgetSpan"
use tinoleaf::prelude::*;
```

:::cards
- reference/commands | Lệnh dòng lệnh | Cờ tham số, danh sách tệp sinh ra, ánh xạ kiểu trường và bộ lọc trường nhạy cảm.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Bảng 12 endpoint, tham số truy vấn, quy ước JSON và mã trạng thái HTTP.
- reference/icons-and-colors | Biểu tượng, màu và khung | Toàn bộ 48 biến thể `Icon`, 5 màu `Color`, `Breakpoint` và `WidgetSpan`.
:::
