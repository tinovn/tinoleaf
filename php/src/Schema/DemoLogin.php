<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Public demo account entry displayed on the sign-in page ($defs/DemoLogin). */
final readonly class DemoLogin implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $label,
        public string $email,
        public string $password,
    ) {}
}
