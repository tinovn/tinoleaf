<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** One selectable option of a select field or select filter ($defs/Choice). */
final readonly class Choice implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $value,
        public string $label,
    ) {}
}
