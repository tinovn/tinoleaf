<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** JSON request body of POST _reorder for tables and has_many relations ($defs/ReorderRequest). */
final readonly class ReorderRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<string>  $keys */
    public function __construct(
        #[ListOf('string')]
        public array $keys,
    ) {}
}
