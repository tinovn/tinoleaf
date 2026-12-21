<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Calendar date or timestamp table column ($defs/DateColumn). */
final readonly class DateColumn implements Column, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'date';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public DateFormat $format,
        public bool $sortable = false,
        public bool $searchable = false,
        public ?Breakpoint $hide_below = null,
    ) {
        $this->type = self::TYPE;
    }
}
