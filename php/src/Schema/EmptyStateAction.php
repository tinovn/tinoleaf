<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Primary link button shown on a table's empty state ($defs/EmptyStateAction). */
final readonly class EmptyStateAction implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $label,
        public string $url,
    ) {}
}
