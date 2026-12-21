<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Dashboard grid placement of a Widget. */
enum WidgetSpan: string
{
    case Full = 'full';
    case Main = 'main';
    case Side = 'side';
}
