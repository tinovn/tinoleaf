<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** One named numeric series returned by a ChartWidget endpoint ($defs/ChartSeriesData). */
final readonly class ChartSeriesData implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<int|float>  $values */
    public function __construct(
        public string $name,
        #[ListOf('number')]
        public array $values,
        public ?Color $color = null,
    ) {}
}
