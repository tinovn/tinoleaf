<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** JSON request body for built-in bulk actions ($defs/BulkActionRequest). */
final readonly class BulkActionRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<string>  $ids */
    public function __construct(
        #[ListOf('string')]
        public array $ids,
    ) {}
}
