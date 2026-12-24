<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Read-only date or datetime infolist entry ($defs/DateEntry). */
final readonly class DateEntry implements Entry, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'date';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public DateFormat $format,
        public ?EntrySpan $span = null,
        #[ValueKind('const_true')]
        public bool $lunar = false,
        /** Only this part of a datetime is shown (schema/v1 1.23). */
        public ?DatePart $part = null,
    ) {
        $this->type = self::TYPE;
    }
}
