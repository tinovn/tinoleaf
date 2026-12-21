<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** One selectable period preset on the dashboard header ($defs/PeriodPreset). */
final readonly class PeriodPreset implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public PeriodPresetKind $value,
        public string $label,
    ) {}
}
