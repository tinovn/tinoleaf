<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Row density of a customizable table ($defs/TableDensity). */
enum TableDensity: string
{
    case Default = 'default';
    case Compact = 'compact';
}
