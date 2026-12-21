<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Body of POST {path}/_relations/{resource}/{key}/{relation}/_detach ($defs/DetachRequest). */
final readonly class DetachRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<string>  $ids */
    public function __construct(
        #[ListOf('string')]
        public array $ids,
    ) {}
}
