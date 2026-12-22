<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Aggregate function declared on a NumberColumn or MoneyColumn ($defs/SummaryKind, schema/v1 1.17). */
enum SummaryKind: string
{
    case Sum = 'sum';
    case Avg = 'avg';
    case Min = 'min';
    case Max = 'max';
}
