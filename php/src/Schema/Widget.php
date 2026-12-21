<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Dashboard widget node discriminated by its JSON "type" property ($defs/Widget). */
interface Widget
{
    /** @var array<string, class-string<self>> */
    public const array TYPES = [
        'stats' => StatsWidget::class,
        'table' => TableWidget::class,
        'chart' => ChartWidget::class,
    ];
}
