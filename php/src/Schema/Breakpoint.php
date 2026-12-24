<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Viewport breakpoint below which a table column is hidden: md = 768 px, lg = 1024 px, xl = 1280 px ($defs/Breakpoint). */
enum Breakpoint: string
{
    case Md = 'md';
    case Lg = 'lg';
    /**
     * For tables only (schema/v1 1.25): the column stays on the cards that phones show below 768 px, and shows again for
     * a user who turns it on in the column menu.
     */
    case Xl = 'xl';
}
