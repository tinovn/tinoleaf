<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Per-row table action node discriminated by "type" ($defs/RowAction). */
interface RowAction
{
    /** @var array<string, class-string<self>> */
    public const array TYPES = [
        'view' => BuiltinRowAction::class,
        'edit' => BuiltinRowAction::class,
        'delete' => BuiltinRowAction::class,
        'restore' => BuiltinRowAction::class,
        'force_delete' => BuiltinRowAction::class,
        'custom' => CustomAction::class,
    ];
}
