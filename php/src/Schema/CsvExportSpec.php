<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** CSV export configuration emitted on Table when the current user may export ($defs/CsvExportSpec). */
final readonly class CsvExportSpec implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public int $max_rows,
        public ?string $filename = null,
    ) {}
}
