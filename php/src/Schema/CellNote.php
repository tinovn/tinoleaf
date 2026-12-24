<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Short text under a cell, computed for the record ($defs/CellNote, schema/v1 1.23). */
final readonly class CellNote implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $text,
        public ?Color $color = null,
    ) {}
}
