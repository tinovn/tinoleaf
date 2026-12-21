<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** One selectable time-range option on a ChartWidget ($defs/ChartRangeOption). */
final readonly class ChartRangeOption implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $key,
        public string $label,
    ) {}
}
