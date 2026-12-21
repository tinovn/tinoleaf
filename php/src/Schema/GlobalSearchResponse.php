<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** JSON response of GET {path}/_search?q= ($defs/GlobalSearchResponse). */
final readonly class GlobalSearchResponse implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<GlobalSearchHit>  $hits */
    public function __construct(
        #[ListOf(GlobalSearchHit::class)]
        public array $hits,
    ) {}
}
