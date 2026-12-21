<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ExtraProperties;

/** JSON request body of POST and PATCH on _records ($defs/RecordInput). */
final readonly class RecordInput implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  array<string, mixed>  $values */
    public function __construct(
        #[ExtraProperties('field_value')]
        public array $values = [],
    ) {}
}
