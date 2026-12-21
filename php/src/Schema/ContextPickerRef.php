<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Working-context picker reference shown in the top bar's left slot ($defs/ContextPickerRef). */
final readonly class ContextPickerRef implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $label,
        public string $endpoint,
    ) {}
}
