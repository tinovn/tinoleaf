<?php

declare(strict_types=1);

namespace Tinoleaf\Actions;

use Carbon\CarbonTimeZone;
use Illuminate\Contracts\Auth\Authenticatable;
use Tinoleaf\Schema\Locale;

/** Execution context passed to custom action handlers. */
final readonly class ActionContext
{
    public function __construct(
        public Authenticatable $user,
        public Locale $locale,
        public CarbonTimeZone $timezone,
        public string $reason = '',
    ) {}
}
