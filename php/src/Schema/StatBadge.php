<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Colored status chip shown on a Stat card ($defs/StatBadge). */
final readonly class StatBadge implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $label,
        public Color $color,
    ) {}
}
