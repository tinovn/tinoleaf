<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Named UI colour palette key ($defs/Palette, schema/v1 1.18). */
enum Palette: string
{
    case Leaf = 'leaf';
    case Ocean = 'ocean';
    case Indigo = 'indigo';
    case Violet = 'violet';
    case Lotus = 'lotus';
    case Amber = 'amber';
    case Teal = 'teal';
    case Slate = 'slate';
}
