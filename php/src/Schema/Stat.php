<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** One KPI tile returned by a StatsWidget endpoint ($defs/Stat). */
final readonly class Stat implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<int|float>  $sparkline */
    public function __construct(
        public string $label,
        public int|float $value,
        public StatFormat $format,
        public ?string $currency = null,
        public ?int $decimals = null,
        public ?string $description = null,
        public ?StatBadge $badge = null,
        public ?Icon $icon = null,
        public ?Color $color = null,
        public ?string $previous_value = null,
        #[ListOf('number')]
        public array $sparkline = [],
    ) {}
}
