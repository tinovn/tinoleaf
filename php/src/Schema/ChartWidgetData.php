<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Response of GET {path}/_widgets/{id}?range=<key> for a ChartWidget ($defs/ChartWidgetData). */
final readonly class ChartWidgetData implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  list<string>  $labels
     * @param  list<ChartSeriesData>  $series
     */
    public function __construct(
        #[ListOf('string')]
        public array $labels,
        #[ListOf(ChartSeriesData::class)]
        public array $series,
        public ?string $summary = null,
        public ?string $delta = null,
        public ?Color $delta_tone = null,
    ) {}
}
