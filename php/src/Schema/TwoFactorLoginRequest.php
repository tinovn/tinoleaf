<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Body of POST {path}/_login/2fa carrying a 6-digit TOTP or recovery code ($defs/TwoFactorLoginRequest). */
final readonly class TwoFactorLoginRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $code,
    ) {}
}
