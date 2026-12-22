<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** One selectable option with an optional helper description ($defs/ChoiceWithDescription). */
final readonly class ChoiceWithDescription implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $value,
        public string $label,
        public ?string $description = null,
        public ?Icon $icon = null,
        public ?Color $color = null,
    ) {}
}
