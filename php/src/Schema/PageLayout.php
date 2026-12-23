<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** The frame of a page, when not the usual one (schema/v1 1.21). */
enum PageLayout: string
{
    case Full = 'full';
}
