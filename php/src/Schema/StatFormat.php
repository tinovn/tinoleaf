<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Value formatting mode of a Stat card. */
enum StatFormat: string
{
    case Number = 'number';
    case Money = 'money';
    case Percent = 'percent';
}
