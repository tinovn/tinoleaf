<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Axis and tooltip value formatting mode of a ChartWidget ($defs/ChartValueFormat). */
enum ChartValueFormat: string
{
    case Number = 'number';
    case Money = 'money';
    case Percent = 'percent';
}
