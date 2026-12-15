---
title: Tra cứu
navTitle: Tổng quan
sectionTitle: Tra cứu
description: Tài liệu tra cứu kỹ thuật đầy đủ cho các lệnh CLI, hợp đồng HTTP và JSON schema v1 cùng toàn bộ hằng số hiển thị của Tinoleaf bản Go.
order: 120
---

Dùng mục tra cứu này để xem nhanh các cờ lệnh sinh mã, quy tắc lọc trường nhạy cảm, danh sách 12 endpoint và mã trạng thái của `schema/v1`, cùng toàn bộ 48 hằng số `schema.Icon` hai lớp trong module Go.

## Các gói và hàm khởi tạo chính {#packages}

Import ba gói `github.com/tinovn/tinoleaf/go`, `github.com/tinovn/tinoleaf/go/schema` và `_ "github.com/tinovn/tinoleaf/go/sqlitefold"` cung cấp đầy đủ builder, hằng số hiển thị và hàm tìm không dấu tiếng Việt trên SQLite:

```go check="New,NewPanel,Resource,NewTable,NewForm,NewSection,NewTextColumn,NewMoneyColumn,NewNumberColumn,NewBadgeColumn,NewToggleColumn,NewDateColumn,NewTextInput,NewTextarea,NewMoneyInput,NewNumberInput,NewSelect,NewToggle,NewDatePicker,NewDateTimePicker,NewSelectFilter,NewTernaryFilter,CreateWith,UpdateWith,NewStatsWidget,NewTableWidget,StatNumber,StatMoney,StatPercent,Value,WidgetContext,Vi,En,Asc,Desc"
import (
	tinoleaf "github.com/tinovn/tinoleaf/go"
	"github.com/tinovn/tinoleaf/go/schema"
	_ "github.com/tinovn/tinoleaf/go/sqlitefold"
)
```

:::cards
- reference/commands | Lệnh dòng lệnh | Cờ tham số, danh sách tệp sinh ra, ánh xạ kiểu trường và bộ lọc trường nhạy cảm.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Bảng 12 endpoint, tham số truy vấn, quy ước JSON và mã trạng thái HTTP.
- reference/icons-and-colors | Biểu tượng, màu và khung | Toàn bộ 48 hằng số `schema.Icon`, 5 màu `schema.Color`, `Breakpoint` và `WidgetSpan`.
:::
