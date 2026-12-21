<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Viewport breakpoint below which a table column is hidden: md = 768 px, lg = 1024 px ($defs/Breakpoint). */
enum Breakpoint: string
{
    case Md = 'md';
    case Lg = 'lg';
}
