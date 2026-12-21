<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** One navigation link emitted by the framework paginator ($defs/PaginatorLink). */
final readonly class PaginatorLink implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public ?string $url,
        public string $label,
        public bool $active,
        public int|null|Omit $page = Omit::Value,
    ) {}
}
