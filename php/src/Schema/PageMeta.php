<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Header metadata and permissions for a panel page ($defs/PageMeta). */
final readonly class PageMeta implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public PageKind $kind,
        public string $title,
        public Can $can,
        public ?ResourceMeta $resource = null,
        public ?string $record_key = null,
        public bool $trashed = false,
        public ?PageLayout $layout = null,
    ) {}
}
