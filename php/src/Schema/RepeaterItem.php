<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ExtraProperties;

/**
 * One item of a repeater field value: sub-field names (plus optional item_key and lock_field)
 * mapped to scalars, string lists, or nested repeater item lists ($defs/RepeaterItem).
 */
final readonly class RepeaterItem implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  array<string, mixed>  $values */
    public function __construct(
        #[ExtraProperties('field_value')]
        public array $values = [],
    ) {}
}
