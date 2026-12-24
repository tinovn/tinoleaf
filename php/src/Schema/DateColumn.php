<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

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
        #[ValueKind('const_true')]
        public bool $lunar = false,
        /** Rows may carry a colored second line for this column (schema/v1 1.23). */
        #[ValueKind('const_true')]
        public bool $note = false,
        /** Only this part of a datetime is shown (schema/v1 1.23). */
        public ?DatePart $part = null,
    ) {
        $this->type = self::TYPE;
    }
}
