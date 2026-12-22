<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\OneOf;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Repeatable list of structured sub-field items up to 2 levels deep ($defs/RepeaterField). */
final readonly class RepeaterField implements Field, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'repeater';

    public string $type;

    /**
     * @param  list<Field>  $fields
     * @param  'full'|1|2|3|4|null  $span
     * @param  list<RepeaterItem>  $default
     */
    public function __construct(
        public string $name,
        public string $label,
        #[OneOf(Field::class)]
        public array $fields,
        public bool $required = false,
        public bool $disabled = false,
        public ?FieldCondition $disabled_when = null,
        public ?FieldCondition $visible_when = null,
        public ?string $hint = null,
        #[ValueKind('field_span')]
        public int|string|null $span = null,
        #[ListOf(RepeaterItem::class)]
        public array $default = [],
        public ?string $add_label = null,
        public ?string $item_key = null,
        public ?string $item_label = null,
        public ?string $lock_field = null,
        #[ValueKind('const_true')]
        public bool $reorderable = false,
        #[ValueKind('const_true')]
        public bool $collapsible = false,
        #[ValueKind('const_true')]
        public bool $cloneable = false,
        public ?int $min_items = null,
        public ?int $max_items = null,
        public ?int $columns = null,
        #[ValueKind('const_true')]
        public bool $keep_on_create_another = false,
    ) {
        $this->type = self::TYPE;
    }
}
