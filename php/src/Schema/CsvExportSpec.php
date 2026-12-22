<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** CSV export configuration emitted on Table when the current user may export ($defs/CsvExportSpec). */
final readonly class CsvExportSpec implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public int $max_rows,
        public ?string $filename = null,
        #[ValueKind('const_true')]
        public bool $can_export_unmasked = false,
    ) {}
}
