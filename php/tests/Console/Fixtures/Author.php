<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console\Fixtures;

use Illuminate\Database\Eloquent\Model;

final class Author extends Model
{
    protected $table = 'authors';
}
