<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** JSON request body of PATCH {path}/_records/{resource}/{key}/_cell ($defs/CellUpdateRequest). */
final readonly class CellUpdateRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $column,
        public string|int|float|bool|null $value,
        public ?string $expected_version = null,
    ) {}
}
