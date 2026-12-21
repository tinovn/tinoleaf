<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Response of GET {path}/_me describing the signed-in user ($defs/Me). */
final readonly class Me implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $id,
        public string $name,
        public string $email,
        public ?string $roles = null,
    ) {}
}
