<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Boolean switch table column, read-only unless `editable` ($defs/ToggleColumn). */
final readonly class ToggleColumn implements Column, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'toggle';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public bool $sortable = false,
        public bool $searchable = false,
        public ?Breakpoint $hide_below = null,
        public ?EditableCellSpec $editable = null,
        /** Rows may carry a colored second line for this column (schema/v1 1.23). */
        #[ValueKind('const_true')]
        public bool $note = false,
    ) {
        $this->type = self::TYPE;
    }
}
