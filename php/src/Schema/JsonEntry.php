<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Read-only monospace JSON block infolist entry ($defs/JsonEntry). */
final readonly class JsonEntry implements Entry, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'json';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public ?EntrySpan $span = null,
        public ?string $placeholder = null,
    ) {
        $this->type = self::TYPE;
    }
}
