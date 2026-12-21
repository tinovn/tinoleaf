<?php

declare(strict_types=1);

namespace App\Policies;

use App\Models\User;

// docs:start warehouse-policy

final class WarehousePanelPolicy
{
    public function viewWarehouse(User $user): bool
    {
        return $user->is_admin || $user->is_warehouse;
    }
}

// docs:end
