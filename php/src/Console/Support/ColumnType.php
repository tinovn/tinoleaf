<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

/**
 * Tinoleaf table column builder selected by FieldMapper for a model column.
 */
enum ColumnType: string
{
    case None = 'none';
    case Text = 'text';
    case Toggle = 'toggle';
    case Money = 'money';
    case Number = 'number';
    case Date = 'date';
    case TextRelation = 'text_relation';
}
