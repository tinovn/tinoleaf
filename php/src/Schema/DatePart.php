<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Part of a timestamp shown by a DateColumn or DateEntry (schema/v1 1.23). */
enum DatePart: string
{
    case Date = 'date';
    case Time = 'time';
}
