<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Response of GET {path}/_widgets/{id} for a StatsWidget ($defs/StatsData). */
final readonly class StatsData implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<Stat>  $stats */
    public function __construct(
        #[ListOf(Stat::class)]
        public array $stats,
    ) {}
}
