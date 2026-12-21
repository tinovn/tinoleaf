<?php

declare(strict_types=1);

namespace Tinoleaf\Widgets;

use Carbon\CarbonImmutable;

/**
 * Normalized dashboard period passed into WidgetContext on GET {path}/_widgets/{id}.
 * Boundaries align with local midnight in the panel's timezone: [$start, $end) in UTC,
 * and when $compare is active, [$previousStart, $previousEnd) is the immediately preceding
 * window of the exact same day count ($previousEnd == $start).
 */
final readonly class ResolvedPeriod
{
    public function __construct(
        public string $preset,
        public string $from,
        public string $to,
        public int $days,
        public CarbonImmutable $start,
        public CarbonImmutable $end,
        public ?CarbonImmutable $previousStart = null,
        public ?CarbonImmutable $previousEnd = null,
        public bool $compare = false,
    ) {}
}
