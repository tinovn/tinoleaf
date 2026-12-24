<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ValueKind;

/** Thumbnail image table column loaded from Row.media ($defs/ImageColumn). */
final readonly class ImageColumn implements Column, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'image';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public bool $sortable = false,
        public bool $searchable = false,
        public ?Breakpoint $hide_below = null,
        public ?ImageRounded $rounded = null,
        /** Rows may carry a colored second line for this column (schema/v1 1.23). */
        #[ValueKind('const_true')]
        public bool $note = false,
    ) {
        $this->type = self::TYPE;
    }
}
