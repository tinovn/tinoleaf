<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Inline cell editor input kind derived from the column and its matching form field ($defs/EditableCellKind). */
enum EditableCellKind: string
{
    case Text = 'text';
    case Number = 'number';
    case Money = 'money';
    case Select = 'select';
}
