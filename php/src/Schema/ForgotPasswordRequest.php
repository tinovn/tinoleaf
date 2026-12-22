<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Body of `POST {path}/_forgot-password` ($defs/ForgotPasswordRequest). */
final readonly class ForgotPasswordRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $email,
    ) {}
}
