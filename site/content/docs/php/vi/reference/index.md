---
title: Tra cứu
navTitle: Tổng quan
sectionTitle: Tra cứu
description: Tài liệu tra cứu kỹ thuật cho các lệnh Artisan, hợp đồng HTTP và JSON schema v1 cùng toàn bộ enum hiển thị của Tinoleaf bản PHP.
order: 120
---

Dùng mục tra cứu này để xem nhanh các lệnh Artisan sinh mã và kiểm tra, quy tắc lọc cột nhạy cảm, danh sách endpoint và mã trạng thái của `schema/v1`, cùng toàn bộ 48 giá trị của enum `Tinoleaf\Schema\Icon`.

## Các namespace chính trong `tinovn/tinoleaf` {#namespaces}

```php check="Tinoleaf,Panel,PanelProvider,Resource,Table,Form,Infolist,Action,HasManyRelation,StatsWidget,PanelNotification,Search,Locale,Icon,Color"
use Tinoleaf\Actions\Action;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Notifications\PanelNotification;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Search\Search;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tinoleaf;
use Tinoleaf\Widgets\StatsWidget;
```

:::cards
- reference/commands | Lệnh Artisan | Cờ tham số, danh sách tệp sinh ra, ánh xạ kiểu cột và bộ lọc cột nhạy cảm.
- reference/http-contract | Schema v1 và hợp đồng HTTP | Bảng endpoint, tham số truy vấn, quy ước JSON và mã trạng thái HTTP.
- reference/icons-and-colors | Biểu tượng, màu và khung | Toàn bộ 48 giá trị `Icon`, 5 màu `Color`, `Breakpoint` và `WidgetSpan`.
:::
