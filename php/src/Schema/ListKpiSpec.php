<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Static definition of one KPI tile in Page.list_kpis ($defs/ListKpiSpec, schema/v1 1.20). */
final readonly class ListKpiSpec implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $id,
        public string $label,
        public StatFormat $format,
        public ?string $currency = null,
        public ?int $decimals = null,
        public ?Icon $icon = null,
        public ?Color $color = null,
        public ?string $filter_tab = null,
    ) {}
}
