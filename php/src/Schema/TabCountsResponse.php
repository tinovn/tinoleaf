<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\MapOf;

/** Response of GET {path}/_tab-counts/{resource} ($defs/TabCountsResponse). */
final readonly class TabCountsResponse implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  array<string, int>  $counts
     */
    public function __construct(
        #[MapOf('int')]
        public array $counts,
    ) {}
}
