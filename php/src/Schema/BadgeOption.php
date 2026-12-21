<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Maps a raw cell value to a display label and semantic color ($defs/BadgeOption). */
final readonly class BadgeOption implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $value,
        public string $label,
        public Color $color,
    ) {}
}
