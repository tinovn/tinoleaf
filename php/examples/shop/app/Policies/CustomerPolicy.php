<?php

declare(strict_types=1);

namespace App\Policies;

use App\Models\Customer;
use App\Models\User;

final class CustomerPolicy
{
    public function viewAny(User $user): bool
    {
        return $user->is_admin;
    }

    public function view(User $user, Customer $customer): bool
    {
        return $user->is_admin;
    }

    public function create(User $user): bool
    {
        return $user->is_admin;
    }

    public function update(User $user, Customer $customer): bool
    {
        return $user->is_admin;
    }

    public function delete(User $user, Customer $customer): bool
    {
        return $user->is_admin;
    }
}
