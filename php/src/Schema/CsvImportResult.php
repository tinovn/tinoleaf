<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** JSON response of 200 on POST {path}/_import/{resource} ($defs/CsvImportResult). */
final readonly class CsvImportResult implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public int $imported,
        public Notification $notification,
    ) {}
}
