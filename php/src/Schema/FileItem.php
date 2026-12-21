<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Stored or staged file item with its same-origin preview/download URL ($defs/FileItem). */
final readonly class FileItem implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $value,
        public string $url,
        public ?string $name = null,
        public ?string $mime = null,
        public ?int $size = null,
    ) {}
}
