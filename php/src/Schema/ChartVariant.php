<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Visual presentation of a ChartWidget ($defs/ChartVariant). */
enum ChartVariant: string
{
    case Bar = 'bar';
    case GroupedBar = 'grouped_bar';
    case Line = 'line';
    case AreaHero = 'area_hero';
    case Donut = 'donut';
}
