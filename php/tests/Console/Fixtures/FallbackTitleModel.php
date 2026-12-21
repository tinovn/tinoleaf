<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console\Fixtures;

use Illuminate\Database\Eloquent\Model;

final class FallbackTitleModel extends Model
{
    protected $table = 'fallback_titles';

    /** @var list<string> */
    protected $hidden = ['password'];
}
