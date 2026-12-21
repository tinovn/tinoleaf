<?php

declare(strict_types=1);

namespace App\Policies;

use App\Models\User;

// docs:start admin-policy

final class AdminPanelPolicy
{
    public function viewPanel(User $user): bool
    {
        return $user->is_admin;
    }

    public function loginGuard(User $user): bool
    {
        return $user->email_verified_at !== null && $user->locked_at === null;
    }
}

// docs:end
