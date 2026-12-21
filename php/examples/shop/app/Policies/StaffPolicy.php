<?php

declare(strict_types=1);

namespace App\Policies;

use App\Models\User;

final class StaffPolicy
{
    public function viewAny(User $user): bool
    {
        return $this->isOwner($user);
    }

    public function view(User $user, User $staff): bool
    {
        return $this->isOwner($user);
    }

    public function create(User $user): bool
    {
        return false;
    }

    public function update(User $user, User $staff): bool
    {
        return false;
    }

    public function delete(User $user, User $staff): bool
    {
        return false;
    }

    public function lock(User $user, User $staff): bool
    {
        return $this->isOwner($user) && $staff->id !== $user->id && $staff->locked_at === null;
    }

    public function unlock(User $user, User $staff): bool
    {
        return $this->isOwner($user) && $staff->locked_at !== null;
    }

    private function isOwner(User $user): bool
    {
        return $user->is_admin && $user->role === 'owner';
    }
}
