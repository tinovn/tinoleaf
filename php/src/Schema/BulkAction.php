<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Bulk table action node discriminated by "type" ($defs/BulkAction). */
interface BulkAction
{
    /** @var array<string, class-string<self>> */
    public const array TYPES = [
        'bulk_delete' => BuiltinBulkAction::class,
        'bulk_restore' => BuiltinBulkAction::class,
        'bulk_force_delete' => BuiltinBulkAction::class,
        'custom' => CustomAction::class,
    ];
}
