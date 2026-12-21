<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Metadata identifying the resource a page or relation manager belongs to ($defs/ResourceMeta). */
final readonly class ResourceMeta implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $slug,
        public string $label,
        public string $singular_label,
    ) {}
}
