<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Data kind of a field declared in Table.advanced_filters ($defs/FilterFieldKind). */
enum FilterFieldKind: string
{
    case Text = 'text';
    case Number = 'number';
    case Money = 'money';
    case Date = 'date';
    case Select = 'select';
    case Boolean = 'boolean';
}
