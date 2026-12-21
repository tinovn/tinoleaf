<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** JSON response of 422 on POST {path}/_import/{resource} when rows failed validation ($defs/CsvImportFailed). */
final readonly class CsvImportFailed implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<CsvImportRowError>  $row_errors */
    public function __construct(
        public string $message,
        #[ListOf(CsvImportRowError::class)]
        public array $row_errors,
        public int $total_errors,
    ) {}
}
