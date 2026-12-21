---
title: Reference
navTitle: Overview
sectionTitle: Reference
description: Technical reference for Artisan commands, the HTTP and JSON schema v1 contract, and all display enums in Tinoleaf PHP.
order: 120
---

Use this reference for Artisan generator and verification flags, sensitive column filtering rules, `schema/v1` endpoints and status codes, and all 48 values of `Tinoleaf\Schema\Icon`.

## Primary namespaces in `tinovn/tinoleaf` {#namespaces}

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
- reference/commands | Artisan commands | Flags, generated files, column type mapping, and sensitive column filters.
- reference/http-contract | Schema v1 and HTTP contract | Endpoints, query parameters, JSON conventions, and HTTP status codes.
- reference/icons-and-colors | Icons, colors, and frames | All 48 `Icon` cases, 5 `Color` tones, `Breakpoint`, and `WidgetSpan`.
:::
