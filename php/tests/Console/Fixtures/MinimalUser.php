<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console\Fixtures;

use Illuminate\Foundation\Auth\User as Authenticatable;

final class MinimalUser extends Authenticatable
{
    protected $table = 'minimal_users';

    /** @var list<string> */
    protected $hidden = ['password'];
}
