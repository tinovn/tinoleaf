<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Column span of an Infolist Entry in a multi-column section. */
enum EntrySpan: string
{
    case Full = 'full';
}
