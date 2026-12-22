<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Calendar date input field exchanging YYYY-MM-DD strings ($defs/DateField). */
final readonly class DateField implements Field, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'date';

    public string $type;

    /**
     * @param  'full'|1|2|3|4|null  $span
     * @param  string|int|float|bool|list<string>|null  $default
     */
    public function __construct(
        public string $name,
        public string $label,
        public bool $required = false,
        public bool $disabled = false,
        public ?FieldCondition $disabled_when = null,
        public ?FieldCondition $visible_when = null,
        public ?string $hint = null,
        public ?string $placeholder = null,
        #[ValueKind('field_span')]
        public int|string|null $span = null,
        #[ValueKind('default_value')]
        public mixed $default = null,
        #[ValueKind('const_true')]
        public bool $lunar = false,
        #[ValueKind('const_true')]
        public bool $keep_on_create_another = false,
    ) {
        $this->type = self::TYPE;
    }
}
