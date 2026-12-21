<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Auth\Support;

use Illuminate\Foundation\Auth\User as AuthenticatableUser;

final class AuthTestUser extends AuthenticatableUser
{
    protected $table = 'users';

    protected $guarded = [];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'is_admin' => 'boolean',
            'is_locked' => 'boolean',
        ];
    }
}
