<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\MapOf;

/** Validation errors for one row of an imported CSV file, where line 1 is the header ($defs/CsvImportRowError). */
final readonly class CsvImportRowError implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  array<string, list<string>>  $errors */
    public function __construct(
        public int $line,
        #[MapOf('string', list: true)]
        public array $errors,
    ) {}
}
