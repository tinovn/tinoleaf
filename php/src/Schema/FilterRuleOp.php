<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Comparison operator of a FilterRule ($defs/FilterRuleOp). */
enum FilterRuleOp: string
{
    case Eq = 'eq';
    case Neq = 'neq';
    case Contains = 'contains';
    case Gt = 'gt';
    case Gte = 'gte';
    case Lt = 'lt';
    case Lte = 'lte';
    case Between = 'between';
    case IsEmpty = 'is_empty';
    case IsNotEmpty = 'is_not_empty';
}
