<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Formatted numeric table column with optional decimals and suffix ($defs/NumberColumn). */
final readonly class NumberColumn implements Column, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'number';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public bool $sortable = false,
        public bool $searchable = false,
        public ?Breakpoint $hide_below = null,
        public ?int $decimals = null,
        public ?string $suffix = null,
        public ?EditableCellSpec $editable = null,
    ) {
        $this->type = self::TYPE;
    }
}
