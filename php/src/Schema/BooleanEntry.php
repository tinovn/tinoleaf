<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Read-only boolean indicator infolist entry with optional custom labels ($defs/BooleanEntry). */
final readonly class BooleanEntry implements Entry, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'boolean';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public ?string $true_label = null,
        public ?string $false_label = null,
        public ?EntrySpan $span = null,
    ) {
        $this->type = self::TYPE;
    }
}
