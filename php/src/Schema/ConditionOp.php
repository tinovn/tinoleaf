<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Comparison operator of a FieldCondition (disabled_when / visible_when). */
enum ConditionOp: string
{
    case Eq = 'eq';
    case Neq = 'neq';
    case In = 'in';
    case NotIn = 'not_in';
    case Filled = 'filled';
    case Blank = 'blank';
}
