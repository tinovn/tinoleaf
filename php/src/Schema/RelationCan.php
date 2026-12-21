<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Actions allowed inside a RelationManager ($defs/RelationCan). */
final readonly class RelationCan implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public bool $create,
        public bool $attach,
        public bool $detach,
    ) {}
}
