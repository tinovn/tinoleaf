<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** JSON error body returned for 401, 403, 404, 429, and 500 responses ($defs/Error). */
final readonly class Error implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $message,
    ) {}
}
