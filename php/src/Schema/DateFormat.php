<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Display format of a DateColumn or DateEntry. */
enum DateFormat: string
{
    case Date = 'date';
    case Datetime = 'datetime';
}
