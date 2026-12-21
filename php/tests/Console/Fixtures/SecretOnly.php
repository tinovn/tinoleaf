<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console\Fixtures;

use Illuminate\Database\Eloquent\Model;

final class SecretOnly extends Model
{
    protected $table = 'secret_only';

    /** @var list<string> */
    protected $hidden = ['password'];
}
