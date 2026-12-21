<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Semantic color mapped to the Tino Design System v2 palette by the renderer ($defs/Color). */
enum Color: string
{
    case Success = 'success';
    case Warning = 'warning';
    case Danger = 'danger';
    case Info = 'info';
    case Neutral = 'neutral';
}
