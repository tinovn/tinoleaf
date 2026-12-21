<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Body of POST {path}/_profile/2fa/confirm ($defs/TwoFactorConfirmRequest). */
final readonly class TwoFactorConfirmRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $code,
    ) {}
}
