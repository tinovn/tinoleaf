<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console\Fixtures;

enum OrderStatus: string
{
    case New = 'new';
    case Ship = 'ship';
    case Paid = 'paid';
}
