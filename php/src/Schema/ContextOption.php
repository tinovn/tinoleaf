<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** One selectable working-context item returned by a context_picker endpoint ($defs/ContextOption). */
final readonly class ContextOption implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $value,
        public string $label,
        public ?string $note = null,
    ) {}
}
