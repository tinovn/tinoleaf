<?php

declare(strict_types=1);

namespace App\Policies;

use App\Models\Order;
use App\Models\User;

final class PreparingOrderPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->is_admin || $user->is_warehouse;
    }

    public function view(User $user, Order $order): bool
    {
        return $user->is_admin || $user->is_warehouse;
    }

    public function create(User $user): bool
    {
        return false;
    }

    public function update(User $user, Order $order): bool
    {
        return false;
    }

    public function delete(User $user, Order $order): bool
    {
        return false;
    }
}
