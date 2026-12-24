---
title: Biểu tượng, màu và khung
navTitle: Biểu tượng và màu
description: Tra cứu đủ 48 biến thể Icon hai lớp, 5 màu ngữ nghĩa Color, ngưỡng Breakpoint, độ rộng WidgetSpan và Locale trong bản Rust.
order: 123
---

Tinoleaf xuất các enum có kiểm kiểu trong `tinoleaf::schema` (đồng thời xuất sẵn qua `tinoleaf::prelude::*`), ánh xạ trực tiếp sang hệ token của Tino Design System v2.

## Màu ngữ nghĩa, điểm ngắt màn hình, độ rộng widget và ngôn ngữ {#cac-enum}

| Enum | Các biến thể | Ý nghĩa |
| --- | --- | --- |
| `Color` | `Success`, `Warning`, `Danger`, `Info`, `Neutral` | Năm sắc thái ngữ nghĩa cho `BadgeColumn`, `Stat::color` và `StatValue::badge` |
| `Breakpoint` | `Md` (`768 px`), `Lg` (`1024 px`), `Xl` (`1280 px`) | Ngưỡng chiều rộng khung nhìn mà dưới mức đó `.hide_below(..)` sẽ ẩn cột bảng |
| `WidgetSpan` | `Full`, `Main` (2/3), `Side` (1/3) | Độ rộng lưới trên trang tổng quan của `StatsWidget` và `TableWidget` |
| `SortDirection` | `Asc`, `Desc` | Chiều sắp xếp mặc định trong `Table::default_sort` |
| `Locale` | `Vi` (mặc định), `En` | Ngôn ngữ giao diện và thông báo máy chủ của panel |

## Đủ 48 biến thể `Icon` hai lớp {#danh-sach-icon}

Dùng `Icon::<BiếnThể>` cho hằng `Resource::ICON` và phương thức `Stat::icon(..)`:

```rust check="Icon,Activity,Badge,Bars,Bell,Blocks,Bolt,Bot,Calendar,Card,Chat,Check,Clipboard,Clock,Code,Coins,Cpu,Crown,Cube,Doc,Filter,Flag,Flow,Gauge,Gear,Globe,Grid,Help,Hourglass,Inbox,Key,Layers,List,Lock,Mail,Moon,Pie,Plug,Radar,Send,Server,Shield,Sliders,Sun,Tag,Template,User,Users,Warning"
const SAMPLE_ICONS: [Icon; 6] = [
    Icon::Cube,
    Icon::Clipboard,
    Icon::Users,
    Icon::Tag,
    Icon::Coins,
    Icon::Shield,
];
```

| Nhóm | Các biến thể `Icon` (`tinoleaf::schema::Icon`) |
| --- | --- |
| Kinh doanh & dữ liệu | `Badge`, `Bars`, `Calendar`, `Card`, `Clipboard`, `Coins`, `Cube`, `Doc`, `Inbox`, `Layers`, `List`, `Pie`, `Tag`, `Template` |
| Người dùng & bảo mật | `Crown`, `Key`, `Lock`, `Shield`, `User`, `Users`, `Warning` |
| Hệ thống & trạng thái | `Activity`, `Bell`, `Blocks`, `Bolt`, `Bot`, `Chat`, `Check`, `Clock`, `Code`, `Cpu`, `Filter`, `Flag`, `Flow`, `Gauge`, `Gear`, `Globe`, `Grid`, `Help`, `Hourglass`, `Mail`, `Moon`, `Plug`, `Radar`, `Send`, `Server`, `Sliders`, `Sun` |

:::cards
- resources/navigation-and-labels | Nhãn, đường dẫn và số đếm menu | Gắn `Resource::ICON` và nhóm điều hướng cho resource.
- tables/columns | Các loại cột | Sử dụng `Color` và `Breakpoint` trên `BadgeColumn` và các cột bảng.
:::
