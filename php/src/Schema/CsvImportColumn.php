<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** One column accepted by a table's CSV importer ($defs/CsvImportColumn). */
final readonly class CsvImportColumn implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $name,
        public string $label,
        public bool $required = false,
    ) {}
}
