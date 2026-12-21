<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** JSON request body of POST {path}/_login ($defs/LoginRequest). */
final readonly class LoginRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $email,
        public string $password,
        public bool $remember = false,
    ) {}
}
