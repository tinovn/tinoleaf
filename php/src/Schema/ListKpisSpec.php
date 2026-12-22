<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Fixed business KPI strip and optional collapsed detail charts on Page.list_kpis ($defs/ListKpisSpec, schema/v1 1.20). */
final readonly class ListKpisSpec implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  list<ListKpiSpec>  $items
     * @param  list<ChartWidget>  $charts
     */
    public function __construct(
        #[ListOf(ListKpiSpec::class)]
        public array $items,
        #[ListOf(ChartWidget::class)]
        public array $charts = [],
        public ?string $charts_label = null,
    ) {}
}
