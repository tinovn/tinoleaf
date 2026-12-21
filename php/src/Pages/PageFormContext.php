<?php

declare(strict_types=1);

namespace Tinoleaf\Pages;

use Carbon\CarbonTimeZone;
use Illuminate\Contracts\Auth\Authenticatable;
use Tinoleaf\Schema\Locale;

/**
 * Context passed to `PageForm::fill(...)` and `PageForm::save(...)` callbacks on a custom page:
 * the authenticated user, the panel locale, and the panel timezone.
 */
final readonly class PageFormContext
{
    public function __construct(
        public Authenticatable $user,
        public Locale $locale,
        public CarbonTimeZone $timezone,
    ) {}
}
