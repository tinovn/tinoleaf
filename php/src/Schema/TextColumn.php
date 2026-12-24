<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Text table column with optional description, mono font, copy button, character limit, and link ($defs/TextColumn). */
final readonly class TextColumn implements Column, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'text';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public bool $sortable = false,
        public bool $searchable = false,
        public ?Breakpoint $hide_below = null,
        public ?string $description = null,
        public bool $mono = false,
        public bool $copyable = false,
        public ?int $limit = null,
        public ?TextLink $link = null,
        public ?EditableCellSpec $editable = null,
        #[ValueKind('const_true')]
        public bool $masked = false,
        /** Rows may carry a colored second line for this column (schema/v1 1.23). */
        #[ValueKind('const_true')]
        public bool $note = false,
        /** Rows may carry an icon tile before this column (schema/v1 1.23). */
        #[ValueKind('const_true')]
        public bool $tile = false,
        /** The value is a month as YYYY-MM (schema/v1 1.23). */
        #[ValueKind('const_true')]
        public bool $month = false,
        /** Wraps by words up to this many lines, 2 to 4 (schema/v1 1.23). */
        public ?int $lines = null,
        /** At least this many pixels wide, 80 to 600 (schema/v1 1.24). */
        public ?int $min_width = null,
    ) {
        $this->type = self::TYPE;
    }
}
