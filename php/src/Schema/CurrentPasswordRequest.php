<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Body of profile endpoints that re-verify the current password ($defs/CurrentPasswordRequest). */
final readonly class CurrentPasswordRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $current_password,
    ) {}
}
