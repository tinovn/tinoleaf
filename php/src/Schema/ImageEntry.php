<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Read-only image or image-grid infolist entry ($defs/ImageEntry). */
final readonly class ImageEntry implements Entry, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'image';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public bool $multiple = false,
        public ?EntrySpan $span = null,
    ) {
        $this->type = self::TYPE;
    }
}
