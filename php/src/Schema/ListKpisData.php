<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** 200 JSON body of GET {path}/_list-kpis/{resource} ($defs/ListKpisData, schema/v1 1.20). */
final readonly class ListKpisData implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<ListKpiItemData>  $items */
    public function __construct(
        #[ListOf(ListKpiItemData::class)]
        public array $items,
    ) {}
}
