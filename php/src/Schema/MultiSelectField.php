<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Multi-value select field with static, relationship, or server-computed options ($defs/MultiSelectField). */
final readonly class MultiSelectField implements Field, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'multi_select';

    public string $type;

    /**
     * @param  'full'|1|2|3|4|null  $span
     * @param  string|int|float|bool|list<string>|null  $default
     * @param  list<Choice>  $options
     * @param  list<string>  $depends_on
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
        #[ListOf(Choice::class)]
        public array $options = [],
        public bool $searchable = false,
        public ?int $min_items = null,
        public ?int $max_items = null,
        #[ValueKind('const_true')]
        public bool $options_from_server = false,
        #[ListOf('string')]
        public array $depends_on = [],
        #[ValueKind('const_true')]
        public bool $keep_on_create_another = false,
    ) {
        $this->type = self::TYPE;
    }
}
