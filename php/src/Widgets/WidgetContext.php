<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use Carbon\CarbonTimeZone;
use Illuminate\Contracts\Auth\Authenticatable;

/** Context passed to widget data callbacks: signed-in user, panel timezone, and validated chart range key. */
final readonly class WidgetContext
{
    public function __construct(
        public Authenticatable $user,
        public CarbonTimeZone $timezone,
        public string $range = '',
    ) {}
}
