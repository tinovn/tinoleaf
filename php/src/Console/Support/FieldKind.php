<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

/**
 * Normalized kind of a model database column derived from Eloquent casts and schema metadata.
 */
enum FieldKind: string
{
    case String = 'string';
    case Bool = 'bool';
    case Int = 'int';
    case Float = 'float';
    case Date = 'date';
    case DateTime = 'datetime';
    case Other = 'other';
}
