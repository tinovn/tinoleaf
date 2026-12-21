<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

/** Built-in per-row action discriminator values in Table.actions. */
enum RowActionType: string
{
    case View = 'view';
    case Edit = 'edit';
    case Delete = 'delete';
    case Restore = 'restore';
    case ForceDelete = 'force_delete';
}
