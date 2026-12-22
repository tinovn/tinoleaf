<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Computed aggregate values across all filtered records for one numeric or money column ($defs/ColumnSummaryValue). */
final readonly class ColumnSummaryValue implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public int|float|null $sum = null,
        public int|float|null $avg = null,
        public int|float|null $min = null,
        public int|float|null $max = null,
    ) {}

    public function isEmpty(): bool
    {
        return $this->sum === null
            && $this->avg === null
            && $this->min === null
            && $this->max === null;
    }
}
