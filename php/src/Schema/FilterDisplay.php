<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Presentation style of a SelectFilter. */
enum FilterDisplay: string
{
    case Dropdown = 'dropdown';
    case Chips = 'chips';
}
