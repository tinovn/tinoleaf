<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Atomic condition inside a FilterQuery ($defs/FilterRule). */
final readonly class FilterRule implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $field,
        public FilterRuleOp $op,
        public string|int|float|bool|null|Omit $value = Omit::Value,
        public string|int|float|bool|null|Omit $value_to = Omit::Value,
    ) {}
}
