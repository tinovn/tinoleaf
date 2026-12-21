<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Sort direction of a table column. */
enum SortDirection: string
{
    case Asc = 'asc';
    case Desc = 'desc';
}
