<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Built-in dashboard period preset identifier ($defs/PeriodPresetKind). */
enum PeriodPresetKind: string
{
    case Today = 'today';
    case Days7 = '7d';
    case Days30 = '30d';
    case Quarter = 'quarter';
    case Year = 'year';
}
