<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Page-level resource action capabilities for the current user ($defs/Can). */
final readonly class Can implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public bool $create,
        public bool $update,
        public bool $delete,
    ) {}
}
