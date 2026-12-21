<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Response of GET {path}/_widgets/{id} for a TableWidget ($defs/TableWidgetData). */
final readonly class TableWidgetData implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<Row>  $data */
    public function __construct(
        #[ListOf(Row::class)]
        public array $data,
    ) {}
}
