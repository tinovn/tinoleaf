<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Corner radius style ($defs/Corners, schema/v1 1.18). */
enum Corners: string
{
    case Round = 'round';
    case Soft = 'soft';
}
