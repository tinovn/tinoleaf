<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Read-only minor-unit integer money infolist entry formatted with its ISO 4217 currency ($defs/MoneyEntry). */
final readonly class MoneyEntry implements Entry, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'money';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public string $currency,
        public ?int $decimals = null,
        public ?EntrySpan $span = null,
    ) {
        $this->type = self::TYPE;
    }
}
