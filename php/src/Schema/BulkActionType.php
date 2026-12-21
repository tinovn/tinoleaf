<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Built-in bulk action discriminator values in Table.bulk_actions. */
enum BulkActionType: string
{
    case BulkDelete = 'bulk_delete';
    case BulkRestore = 'bulk_restore';
    case BulkForceDelete = 'bulk_force_delete';
}
