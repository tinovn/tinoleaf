<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Custom title, description, and link button shown when a table has no rows ($defs/EmptyState). */
final readonly class EmptyState implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $title,
        public ?string $description = null,
        public ?EmptyStateAction $action = null,
    ) {}
}
