<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Condition that locks (disabled_when) or shows (visible_when) a form field ($defs/FieldCondition). */
final readonly class FieldCondition implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<string|int|float|bool>  $values */
    public function __construct(
        public string $field,
        public ConditionOp $op,
        #[ValueKind('condition_value')]
        public string|int|float|bool|null $value = null,
        #[ListOf('condition_value')]
        public array $values = [],
    ) {}
}
