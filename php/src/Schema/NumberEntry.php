<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Read-only formatted numeric infolist entry with optional decimals and suffix ($defs/NumberEntry). */
final readonly class NumberEntry implements Entry, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'number';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public ?int $decimals = null,
        public ?string $suffix = null,
        public ?EntrySpan $span = null,
    ) {
        $this->type = self::TYPE;
    }
}
