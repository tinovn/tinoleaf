<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Computed value or isolated failure state for one tile in ListKpisData ($defs/ListKpiItemData, schema/v1 1.20). */
final readonly class ListKpiItemData implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $id,
        public int|float|null $value = null,
        public ?string $note = null,
        #[ValueKind('const_true')]
        public bool $error = false,
    ) {}
}
