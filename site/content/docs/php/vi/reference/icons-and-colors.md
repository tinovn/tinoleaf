---
title: Biểu tượng, màu và khung
navTitle: Biểu tượng và màu
description: Tra cứu đủ 48 giá trị enum Tinoleaf\Schema\Icon hai lớp, 5 màu ngữ nghĩa Color, Breakpoint, WidgetSpan, SortDirection và Locale trong bản PHP.
order: 123
---

Tinoleaf PHP định nghĩa các backed enum dưới `Tinoleaf\Schema\` và `Tinoleaf\Tables\`, ánh xạ trực tiếp sang hệ token của Tino Design System v2.

## Màu ngữ nghĩa, điểm ngắt màn hình, độ rộng widget và ngôn ngữ {#cac-enum}

| Enum | Các giá trị | Ý nghĩa |
| --- | --- | --- |
| `Tinoleaf\Schema\Color` | `Color::Success`, `Color::Warning`, `Color::Danger`, `Color::Info`, `Color::Neutral` | Năm sắc thái ngữ nghĩa cho `BadgeColumn`, `BadgeEntry`, `Action::color()`, `Stat::color()` và `StatValue::badge()` |
| `Tinoleaf\Schema\Breakpoint` | `Breakpoint::Md` (`768 px`), `Breakpoint::Lg` (`1024 px`), `Breakpoint::Xl` (`1280 px`) | Ngưỡng chiều rộng khung nhìn mà dưới mức đó `->hideBelow(...)` ẩn cột bảng |
| `Tinoleaf\Schema\WidgetSpan` | `WidgetSpan::Full`, `WidgetSpan::Main` (2/3), `WidgetSpan::Side` (1/3) | Độ rộng lưới trên trang tổng quan của `StatsWidget`, `ChartWidget` và `TableWidget` |
| `Tinoleaf\Tables\SortDirection` | `SortDirection::Asc`, `SortDirection::Desc` | Chiều sắp xếp mặc định trong `Table::defaultSort()` |
| `Tinoleaf\Schema\Locale` | `Locale::Vi` (mặc định), `Locale::En` | Ngôn ngữ giao diện và thông báo máy chủ của `Panel` |

## Đủ 48 giá trị `Tinoleaf\Schema\Icon` hai lớp {#danh-sach-icon}

Dùng `Icon::<Tên>` cho `Resource::$icon`, `Panel::cluster()`, `Tab::icon()`, `Action::icon()` và `Stat::icon()`:

```php check="Icon"
use Tinoleaf\Schema\Icon;

$sampleIcons = [
    Icon::Cube,
    Icon::Clipboard,
    Icon::Users,
    Icon::Tag,
    Icon::Coins,
    Icon::Shield,
];
```

| Nhóm | Các giá trị `Tinoleaf\Schema\Icon` |
| --- | --- |
| Kinh doanh & dữ liệu | `Badge`, `Bars`, `Calendar`, `Card`, `Clipboard`, `Coins`, `Cube`, `Doc`, `Inbox`, `Layers`, `List`, `Pie`, `Tag`, `Template` |
| Người dùng & bảo mật | `Crown`, `Key`, `Lock`, `Shield`, `User`, `Users`, `Warning` |
| Hệ thống & trạng thái | `Activity`, `Bell`, `Blocks`, `Bolt`, `Bot`, `Chat`, `Check`, `Clock`, `Code`, `Cpu`, `Filter`, `Flag`, `Flow`, `Gauge`, `Gear`, `Globe`, `Grid`, `Help`, `Hourglass`, `Mail`, `Moon`, `Plug`, `Radar`, `Send`, `Server`, `Sliders`, `Sun` |

:::cards
- resources/navigation-and-labels | Nhãn, đường dẫn và số đếm menu | Gắn `Resource::$icon` và nhóm điều hướng cho resource.
- tables/columns | Các loại cột | Sử dụng `Color` và `Breakpoint` trên `BadgeColumn` và các cột bảng.
:::
