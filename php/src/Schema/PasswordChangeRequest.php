<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Body of POST {path}/_profile/password ($defs/PasswordChangeRequest). */
final readonly class PasswordChangeRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $current_password,
        public string $password,
        public string $password_confirmation,
    ) {}
}
