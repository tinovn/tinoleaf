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
    /** Date fields: today in the panel's timezone (schema/v1 1.22). */
    case Today = 'today';
    /** Date fields: before today (schema/v1 1.22). */
    case Past = 'past';
    /** Date fields: today or later (schema/v1 1.22). */
    case Upcoming = 'upcoming';
    /** Date fields: from today to `value` days later (schema/v1 1.22). */
    case NextDays = 'next_days';
}
