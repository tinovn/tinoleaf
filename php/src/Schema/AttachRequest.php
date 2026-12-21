<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Body of POST {path}/_relations/{resource}/{key}/{relation}/_attach ($defs/AttachRequest). */
final readonly class AttachRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $id,
    ) {}
}
