---
title: Biểu tượng, màu và khung
navTitle: Biểu tượng và màu
description: Tra cứu đủ 48 hằng số schema.Icon hai lớp, 5 màu ngữ nghĩa schema.Color, ngưỡng Breakpoint, độ rộng WidgetSpan và Locale trong bản Go.
order: 123
---

Tinoleaf xuất các hằng số có kiểm kiểu trong `github.com/tinovn/tinoleaf/go/schema` và `github.com/tinovn/tinoleaf/go`, ánh xạ trực tiếp sang hệ token của Tino Design System v2.

## Màu ngữ nghĩa, điểm ngắt màn hình, độ rộng widget và ngôn ngữ {#cac-enum}

| Kiểu | Các hằng số | Ý nghĩa |
| --- | --- | --- |
| `schema.Color` | `ColorSuccess`, `ColorWarning`, `ColorDanger`, `ColorInfo`, `ColorNeutral` | Năm sắc thái ngữ nghĩa cho `NewBadgeColumn`, `Stat.Color` và `StatValue.Badge` |
| `schema.Breakpoint` | `BreakpointMd` (`768 px`), `BreakpointLg` (`1024 px`), `BreakpointXl` (`1280 px`) | Ngưỡng chiều rộng khung nhìn mà dưới mức đó `.HideBelow(..)` sẽ ẩn cột bảng |
| `schema.WidgetSpan` | `WidgetSpanFull`, `WidgetSpanMain` (2/3), `WidgetSpanSide` (1/3) | Độ rộng lưới trên trang tổng quan của `StatsWidget` và `TableWidget` |
| `tinoleaf.SortDirection` | `tinoleaf.Asc`, `tinoleaf.Desc` | Chiều sắp xếp mặc định trong `Table.DefaultSort` |
| `tinoleaf.Locale` | `tinoleaf.Vi` (mặc định), `tinoleaf.En` | Ngôn ngữ giao diện và thông báo máy chủ của panel |

## Đủ 48 hằng số `schema.Icon` hai lớp {#danh-sach-icon}

Dùng `schema.Icon<Tên>` cho trường `Resource.Icon` và phương thức `Stat.Icon(..)`:

```go check="Icon,IconActivity,IconBadge,IconBars,IconBell,IconBlocks,IconBolt,IconBot,IconCalendar,IconCard,IconChat,IconCheck,IconClipboard,IconClock,IconCode,IconCoins,IconCpu,IconCrown,IconCube,IconDoc,IconFilter,IconFlag,IconFlow,IconGauge,IconGear,IconGlobe,IconGrid,IconHelp,IconHourglass,IconInbox,IconKey,IconLayers,IconList,IconLock,IconMail,IconMoon,IconPie,IconPlug,IconRadar,IconSend,IconServer,IconShield,IconSliders,IconSun,IconTag,IconTemplate,IconUser,IconUsers,IconWarning"
var sampleIcons = []schema.Icon{
	schema.IconCube,
	schema.IconClipboard,
	schema.IconUsers,
	schema.IconTag,
	schema.IconCoins,
	schema.IconShield,
}
```

| Nhóm | Các hằng số `schema.Icon` (`github.com/tinovn/tinoleaf/go/schema`) |
| --- | --- |
| Kinh doanh & dữ liệu | `IconBadge`, `IconBars`, `IconCalendar`, `IconCard`, `IconClipboard`, `IconCoins`, `IconCube`, `IconDoc`, `IconInbox`, `IconLayers`, `IconList`, `IconPie`, `IconTag`, `IconTemplate` |
| Người dùng & bảo mật | `IconCrown`, `IconKey`, `IconLock`, `IconShield`, `IconUser`, `IconUsers`, `IconWarning` |
| Hệ thống & trạng thái | `IconActivity`, `IconBell`, `IconBlocks`, `IconBolt`, `IconBot`, `IconChat`, `IconCheck`, `IconClock`, `IconCode`, `IconCpu`, `IconFilter`, `IconFlag`, `IconFlow`, `IconGauge`, `IconGear`, `IconGlobe`, `IconGrid`, `IconHelp`, `IconHourglass`, `IconMail`, `IconMoon`, `IconPlug`, `IconRadar`, `IconSend`, `IconServer`, `IconSliders`, `IconSun` |

:::cards
- resources/navigation-and-labels | Nhãn, đường dẫn và số đếm menu | Gắn `Resource.Icon` và nhóm điều hướng cho resource.
- tables/columns | Các loại cột | Sử dụng `schema.Color` và `schema.Breakpoint` trên `NewBadgeColumn` và các cột bảng.
:::
