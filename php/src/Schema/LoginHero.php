<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Custom same-origin hero artwork and optional copy for the sign-in page ($defs/LoginHero). */
final readonly class LoginHero implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $image_url,
        public ?string $label = null,
        public ?string $title = null,
        public ?string $text = null,
    ) {}
}
