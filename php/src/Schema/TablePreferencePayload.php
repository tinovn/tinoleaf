<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** One user's saved column order, hidden columns, and row density ($defs/TablePreferencePayload). */
final readonly class TablePreferencePayload implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  list<string>  $column_order
     * @param  list<string>  $hidden_columns
     */
    public function __construct(
        #[ListOf('string')]
        public array $column_order,
        #[ListOf('string')]
        public array $hidden_columns,
        public TableDensity $density,
    ) {}
}
