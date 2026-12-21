<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Response of POST (201) and PATCH (200) on _records ($defs/Saved). */
final readonly class Saved implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $key,
    ) {}
}
