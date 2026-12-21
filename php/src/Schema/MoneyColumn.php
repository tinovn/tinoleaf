<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Minor-unit integer money table column formatted with its ISO 4217 currency ($defs/MoneyColumn). */
final readonly class MoneyColumn implements Column, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'money';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public string $currency,
        public bool $sortable = false,
        public bool $searchable = false,
        public ?Breakpoint $hide_below = null,
        public ?int $decimals = null,
        public ?EditableCellSpec $editable = null,
    ) {
        $this->type = self::TYPE;
    }
}
