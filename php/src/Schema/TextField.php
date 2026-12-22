<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Single-line text input field ($defs/TextField). */
final readonly class TextField implements Field, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'text';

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
        public ?TextInputType $input = null,
        public ?int $max_length = null,
        public bool $mono = false,
        public ?string $suffix = null,
        public ?VnTextFormat $vn_format = null,
        #[ValueKind('const_true')]
        public bool $phone_e164 = false,
        #[ValueKind('const_true')]
        public bool $no_character_count = false,
        #[ValueKind('const_true')]
        public bool $keep_on_create_another = false,
    ) {
        $this->type = self::TYPE;
    }
}
