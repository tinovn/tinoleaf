<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Table filter node discriminated by its JSON "type" property ($defs/Filter). */
interface Filter
{
    /** @var array<string, class-string<self>> */
    public const array TYPES = [
        'select' => SelectFilter::class,
        'ternary' => TernaryFilter::class,
        'date_range' => DateRangeFilter::class,
        'month' => MonthFilter::class,
    ];
}
