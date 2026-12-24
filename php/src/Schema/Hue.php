<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Color of an icon tile: it tells kinds apart and says nothing about status ($defs/Hue, schema/v1 1.23). */
enum Hue: string
{
    case Green = 'green';
    case Blue = 'blue';
    case Violet = 'violet';
    case Amber = 'amber';
    case Red = 'red';
    case Teal = 'teal';
    case Slate = 'slate';
}
