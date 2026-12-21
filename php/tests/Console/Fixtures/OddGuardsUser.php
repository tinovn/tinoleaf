<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console\Fixtures;

use Illuminate\Foundation\Auth\User as Authenticatable;

final class OddGuardsUser extends Authenticatable
{
    protected $table = 'odd_guards_users';

    /** @var list<string> */
    protected $hidden = ['password'];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'is_admin' => 'boolean',
            'locked_at' => 'boolean',
            'email_verified_at' => 'datetime',
        ];
    }
}
