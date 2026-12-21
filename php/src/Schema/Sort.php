<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Default table sort column and direction ($defs/Sort). */
final readonly class Sort implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $column,
        public SortDirection $direction,
    ) {}
}
