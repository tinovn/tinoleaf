<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** CSV import configuration emitted on Table when the current user may import and create ($defs/CsvImportSpec). */
final readonly class CsvImportSpec implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<CsvImportColumn>  $columns */
    public function __construct(
        public int $max_rows,
        public int $max_kb,
        #[ListOf(CsvImportColumn::class)]
        public array $columns,
    ) {}
}
