<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console\Fixtures;

use Illuminate\Foundation\Auth\User as Authenticatable;

final class GuardedUser extends Authenticatable
{
    protected $table = 'guarded_users';

    /** @var list<string> */
    protected $hidden = ['password', 'remember_token', 'two_factor_secret'];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'is_admin' => 'boolean',
            'is_locked' => 'boolean',
            'banned_at' => 'datetime',
            'email_verified_at' => 'datetime',
        ];
    }
}
