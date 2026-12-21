<?php

declare(strict_types=1);

namespace Tinoleaf\Tables;

use Tinoleaf\Schema\SortDirection as SchemaSortDirection;

/** Sort direction of a table column. */
enum SortDirection: string
{
    case Asc = 'asc';
    case Desc = 'desc';

    public function toSchema(): SchemaSortDirection
    {
        return match ($this) {
            self::Asc => SchemaSortDirection::Asc,
            self::Desc => SchemaSortDirection::Desc,
        };
    }
}
