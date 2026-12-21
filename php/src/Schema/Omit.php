<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/**
 * Sentinel default for optional schema fields whose JSON value may also be explicit null
 * (paginator URLs on Rows and page on PaginatorLink).
 */
enum Omit
{
    case Value;
}
