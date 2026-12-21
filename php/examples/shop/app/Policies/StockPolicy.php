<?php

declare(strict_types=1);

namespace App\Policies;

use App\Models\Product;
use App\Models\User;

final class StockPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->is_admin || $user->is_warehouse;
    }

    public function view(User $user, Product $product): bool
    {
        return $user->is_admin || $user->is_warehouse;
    }

    public function create(User $user): bool
    {
        return false;
    }

    public function update(User $user, Product $product): bool
    {
        return $user->is_admin || $user->is_warehouse;
    }

    public function delete(User $user, Product $product): bool
    {
        return false;
    }
}
