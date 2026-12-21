<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Read-only text infolist entry with optional mono font, copy button, placeholder, and link ($defs/TextEntry). */
final readonly class TextEntry implements Entry, JsonSerializable
{
    use SerializesToSchemaJson;

    public const string TYPE = 'text';

    public string $type;

    public function __construct(
        public string $name,
        public string $label,
        public bool $mono = false,
        public bool $copyable = false,
        public ?EntrySpan $span = null,
        public ?string $placeholder = null,
        public ?TextLink $link = null,
    ) {
        $this->type = self::TYPE;
    }
}
